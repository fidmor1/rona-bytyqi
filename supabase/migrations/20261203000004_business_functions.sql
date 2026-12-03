-- =============================================================================
-- RONA BYTYQI — 0004 Business functions.
-- All state-changing commerce operations run inside single database
-- transactions with row locks so that:
--   * two customers can never buy the same last piece (SELECT ... FOR UPDATE),
--   * production capacity cannot be over-booked,
--   * duplicate payment notifications never deduct stock twice,
--   * every inventory change lands in the append-only ledger.
-- Lock order (deadlock avoidance): orders -> inventory_levels (by variant_id)
-- -> production_weeks (by week_start).
-- These functions are callable only by the service role (see 0005).
-- Errors are raised as 'RB_<CODE>: detail' so the application can map them.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Working-day calendar
-- ---------------------------------------------------------------------------
create or replace function public.rb_working_weekdays() returns int[]
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select array_agg(x::int) from jsonb_array_elements_text(public.rb_setting('production')->'working_weekdays') x),
    array[1,2,3,4,5]
  )
$$;

create or replace function public.rb_is_working_day(p_day date) returns boolean
language sql stable security definer set search_path = public as $$
  select extract(isodow from p_day)::int = any(public.rb_working_weekdays())
     and not exists (select 1 from public.non_working_days where day = p_day)
$$;

-- The first working day strictly after p_from + p_days working days.
-- rb_add_working_days('Mon', 0) = 'Mon' if working, else next working day.
create or replace function public.rb_add_working_days(p_from date, p_days int) returns date
language plpgsql stable security definer set search_path = public as $$
declare
  d date := p_from;
  n int := 0;
begin
  if p_days < 0 then raise exception 'RB_INVALID: negative working days'; end if;
  while not public.rb_is_working_day(d) loop d := d + 1; end loop;
  while n < p_days loop
    d := d + 1;
    if public.rb_is_working_day(d) then n := n + 1; end if;
  end loop;
  return d;
end $$;

-- "Today" in the studio's time zone (Kosovo).
create or replace function public.rb_studio_today() returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce(public.rb_setting('store')->>'timezone', 'Europe/Belgrade'))::date
$$;

-- ---------------------------------------------------------------------------
-- Pricing helper (EUR cents): variant override > sale price > base price
-- ---------------------------------------------------------------------------
create or replace function public.rb_effective_price_eur(p_product public.products, p_variant public.product_variants)
returns int language sql immutable as $$
  select coalesce(p_variant.price_override_cents, p_product.sale_price_cents, p_product.price_cents)
$$;

-- ---------------------------------------------------------------------------
-- Inventory primitive: apply deltas to one level row and write the ledger.
-- The caller must already hold the row lock when correctness depends on it.
-- ---------------------------------------------------------------------------
create or replace function public.rb_default_location() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.inventory_locations order by is_default desc, created_at limit 1
$$;

create or replace function public.rb_inventory_apply(
  p_variant uuid, p_location uuid,
  p_on_hand int, p_reserved int, p_sold int, p_returned int, p_damaged int,
  p_reason public.inventory_reason, p_ref_type text, p_ref_id uuid, p_note text,
  p_actor uuid, p_actor_label text
) returns public.inventory_levels
language plpgsql security definer set search_path = public as $$
declare
  v public.inventory_levels;
begin
  insert into public.inventory_levels(variant_id, location_id)
  values (p_variant, p_location) on conflict do nothing;

  update public.inventory_levels
     set on_hand = on_hand + p_on_hand,
         reserved = reserved + p_reserved,
         sold = sold + p_sold,
         returned = returned + p_returned,
         damaged = damaged + p_damaged
   where variant_id = p_variant and location_id = p_location
  returning * into v;

  insert into public.inventory_movements(variant_id, location_id, reason, on_hand_change, reserved_change,
    on_hand_after, reserved_after, reference_type, reference_id, note, actor_id, actor_label)
  values (p_variant, p_location, p_reason, p_on_hand, p_reserved, v.on_hand, v.reserved,
    p_ref_type, p_ref_id, p_note, p_actor, coalesce(p_actor_label, 'system'));
  return v;
exception when check_violation then
  raise exception 'RB_INVENTORY_CONSTRAINT: stock for variant % cannot go below zero or below reserved quantity', p_variant;
end $$;

-- Manual stock adjustment by an administrator (receipt, correction, damage...).
create or replace function public.rb_adjust_inventory(
  p_variant uuid, p_location uuid, p_change int, p_reason public.inventory_reason,
  p_note text, p_actor uuid, p_actor_label text, p_bin_location text default null
) returns public.inventory_levels
language plpgsql security definer set search_path = public as $$
declare
  v_loc uuid := coalesce(p_location, public.rb_default_location());
  v public.inventory_levels;
begin
  if p_reason not in ('initial_stock', 'stock_received', 'manual_adjustment', 'stock_count_correction', 'damaged', 'damaged_written_off', 'transfer') then
    raise exception 'RB_INVALID: reason % is not a manual adjustment reason', p_reason;
  end if;
  if coalesce(trim(p_note), '') = '' and p_reason in ('manual_adjustment', 'stock_count_correction', 'damaged', 'damaged_written_off') then
    raise exception 'RB_INVALID: a note is required for this adjustment';
  end if;
  insert into public.inventory_levels(variant_id, location_id) values (p_variant, v_loc) on conflict do nothing;
  perform 1 from public.inventory_levels where variant_id = p_variant and location_id = v_loc for update;

  if p_reason = 'damaged' then
    if p_change >= 0 then raise exception 'RB_INVALID: damaged adjustments must be negative'; end if;
    v := public.rb_inventory_apply(p_variant, v_loc, p_change, 0, 0, 0, -p_change, p_reason, 'adjustment', null, p_note, p_actor, p_actor_label);
  else
    v := public.rb_inventory_apply(p_variant, v_loc, p_change, 0, 0, 0, 0, p_reason, 'adjustment', null, p_note, p_actor, p_actor_label);
  end if;
  if p_bin_location is not null then
    update public.inventory_levels set bin_location = nullif(trim(p_bin_location), '')
     where variant_id = p_variant and location_id = v_loc returning * into v;
  end if;
  return v;
end $$;

-- Set the physical count (stock-take): records the difference as a correction.
create or replace function public.rb_set_inventory_count(
  p_variant uuid, p_location uuid, p_count int, p_note text, p_actor uuid, p_actor_label text
) returns public.inventory_levels
language plpgsql security definer set search_path = public as $$
declare
  v_loc uuid := coalesce(p_location, public.rb_default_location());
  v_cur int;
begin
  if p_count < 0 then raise exception 'RB_INVALID: count cannot be negative'; end if;
  insert into public.inventory_levels(variant_id, location_id) values (p_variant, v_loc) on conflict do nothing;
  select on_hand into v_cur from public.inventory_levels where variant_id = p_variant and location_id = v_loc for update;
  if v_cur = p_count then
    return (select l from public.inventory_levels l where variant_id = p_variant and location_id = v_loc);
  end if;
  return public.rb_inventory_apply(p_variant, v_loc, p_count - v_cur, 0, 0, 0, 0,
    case when v_cur = 0 and not exists (select 1 from public.inventory_movements where variant_id = p_variant)
         then 'initial_stock'::public.inventory_reason else 'stock_count_correction'::public.inventory_reason end,
    'adjustment', null, coalesce(nullif(trim(p_note), ''), 'Stock count'), p_actor, p_actor_label);
end $$;

-- ---------------------------------------------------------------------------
-- Production capacity
-- ---------------------------------------------------------------------------
create or replace function public.rb_week_start(p_day date) returns date
language sql immutable as $$ select (p_day - (extract(isodow from p_day)::int - 1))::date $$;

-- Books p_units of capacity in the first week (from p_earliest) with room.
-- Returns the week_start or null when nothing is free within the horizon.
create or replace function public.rb_book_capacity(p_units int, p_earliest date) returns date
language plpgsql security definer set search_path = public as $$
declare
  v_default int := coalesce((public.rb_setting('production')->>'weekly_capacity_units')::int, 0);
  v_horizon int := coalesce((public.rb_setting('production')->>'booking_horizon_weeks')::int, 26);
  v_week date := public.rb_week_start(p_earliest);
  w public.production_weeks;
  i int;
begin
  for i in 0 .. v_horizon - 1 loop
    insert into public.production_weeks(week_start) values (v_week) on conflict do nothing;
    select * into w from public.production_weeks where week_start = v_week for update;
    if w.used_units + p_units <= coalesce(w.capacity_units, v_default) then
      update public.production_weeks set used_units = used_units + p_units where week_start = v_week;
      return v_week;
    end if;
    v_week := v_week + 7;
  end loop;
  return null;
end $$;

-- Read-only preview of the first week with room (no lock, no booking).
create or replace function public.rb_preview_capacity(p_units int, p_earliest date) returns date
language plpgsql stable security definer set search_path = public as $$
declare
  v_default int := coalesce((public.rb_setting('production')->>'weekly_capacity_units')::int, 0);
  v_horizon int := coalesce((public.rb_setting('production')->>'booking_horizon_weeks')::int, 26);
  v_week date := public.rb_week_start(p_earliest);
  v_used int; v_cap int;
  i int;
begin
  for i in 0 .. v_horizon - 1 loop
    select used_units, capacity_units into v_used, v_cap from public.production_weeks where week_start = v_week;
    if coalesce(v_used, 0) + p_units <= coalesce(v_cap, v_default) then return v_week; end if;
    v_week := v_week + 7;
  end loop;
  return null;
end $$;

create or replace function public.rb_release_capacity(p_week date, p_units int) returns void
language sql security definer set search_path = public as $$
  update public.production_weeks set used_units = greatest(0, used_units - p_units) where week_start = p_week;
$$;

-- ---------------------------------------------------------------------------
-- Storefront availability (safe for anonymous callers: never exposes exact
-- stock above 10 and never exposes cost or internal data).
-- ---------------------------------------------------------------------------
create or replace function public.rb_product_availability(p_product_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.products;
  v_today date := public.rb_studio_today();
  v_start date; v_week date;
  v_defaults jsonb := coalesce(public.rb_setting('fulfilment'), '{}'::jsonb);
  v_variants jsonb;
begin
  select * into p from public.products where id = p_product_id and status = 'published';
  if not found then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'variant_id', v.id, 'size', v.size, 'color', v.color,
      'available', least(10, greatest(0, coalesce(s.available, 0)))
    ) order by v.sort_order, v.size, v.color), '[]'::jsonb)
    into v_variants
    from public.product_variants v
    left join lateral (
      select sum(l.on_hand - l.reserved)::int as available from public.inventory_levels l where l.variant_id = v.id
    ) s on true
   where v.product_id = p.id and v.is_active;

  if p.fulfilment_type = 'ready_to_ship' then
    return jsonb_build_object(
      'fulfilment_type', p.fulfilment_type,
      'variants', v_variants,
      'dispatch_from', public.rb_add_working_days(v_today, coalesce(p.dispatch_days_min, (v_defaults->>'dispatch_days_min')::int, 1)),
      'dispatch_to', public.rb_add_working_days(v_today, coalesce(p.dispatch_days_max, (v_defaults->>'dispatch_days_max')::int, 3))
    );
  end if;

  -- Made to order: availability is controlled by production capacity, not stock.
  v_week := public.rb_preview_capacity(p.production_units, public.rb_add_working_days(v_today, 1));
  if v_week is null or p.production_days_max is null then
    return jsonb_build_object('fulfilment_type', p.fulfilment_type, 'variants', v_variants,
      'mto_available', false, 'production_days_min', p.production_days_min, 'production_days_max', p.production_days_max);
  end if;
  v_start := public.rb_add_working_days(greatest(public.rb_add_working_days(v_today, 1), v_week), 0);
  return jsonb_build_object(
    'fulfilment_type', p.fulfilment_type,
    'variants', v_variants,
    'mto_available', true,
    'production_days_min', p.production_days_min,
    'production_days_max', p.production_days_max,
    'production_start', v_start,
    'dispatch_from', public.rb_add_working_days(v_start, coalesce(p.production_days_min, p.production_days_max)),
    'dispatch_to', public.rb_add_working_days(v_start, p.production_days_max)
  );
end $$;

-- Listing-level availability for many products at once (filters / badges).
create or replace function public.rb_catalog_availability(p_product_ids uuid[])
returns table(product_id uuid, in_stock boolean, low_stock boolean)
language sql stable security definer set search_path = public as $$
  with stock as (
    select v.product_id, sum(greatest(0, l.on_hand - l.reserved))::int as available
      from public.product_variants v
      join public.inventory_levels l on l.variant_id = v.id
     where v.product_id = any(p_product_ids) and v.is_active
     group by v.product_id
  )
  select p.id,
         case when p.fulfilment_type = 'made_to_order'
              then p.production_days_max is not null
                   and public.rb_preview_capacity(p.production_units, public.rb_add_working_days(public.rb_studio_today(), 1)) is not null
              else coalesce(s.available, 0) > 0 end,
         p.fulfilment_type = 'ready_to_ship' and coalesce(s.available, 0) between 1 and 2
    from public.products p
    left join stock s on s.product_id = p.id
   where p.id = any(p_product_ids) and p.status = 'published'
$$;

-- ---------------------------------------------------------------------------
-- E-mail outbox helper (respects template enable switch, deduplicates)
-- ---------------------------------------------------------------------------
create or replace function public.rb_enqueue_email(
  p_to text, p_template text, p_locale text, p_vars jsonb, p_order uuid, p_dedupe text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.email_templates where key = p_template and is_enabled) then
    return;
  end if;
  insert into public.email_outbox(to_email, template_key, locale, variables, order_id, dedupe_key)
  values (p_to, p_template, coalesce(p_locale, 'en'), coalesce(p_vars, '{}'::jsonb), p_order, p_dedupe)
  on conflict (dedupe_key) do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- PLACE ORDER
-- The application computes the quote (shipping, tax, discount, FX) on the
-- server and passes it here; this function re-validates prices, reserves
-- stock / capacity atomically and creates the order. Idempotent on
-- idempotency_key (double-clicks, retries and refreshes create one order).
-- ---------------------------------------------------------------------------
create or replace function public.rb_place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_existing public.orders;
  v_method public.payment_methods;
  v_customer_id uuid;
  v_order_id uuid := coalesce(nullif(p->>'order_id', '')::uuid, gen_random_uuid());
  v_order_number text;
  v_expires timestamptz;
  v_today date := public.rb_studio_today();
  v_defaults jsonb := coalesce(public.rb_setting('fulfilment'), '{}'::jsonb);
  v_item jsonb;
  v_items jsonb;
  v_product public.products;
  v_variant public.product_variants;
  v_level public.inventory_levels;
  v_item_id uuid;
  v_qty int;
  v_week date;
  v_start date;
  v_from date; v_to date;
  v_order_from date; v_order_to date;
  v_subtotal int := 0;
  v_has_mto boolean := false;
  v_discount public.discount_codes;
  v_image text;
begin
  -- 1. Idempotency
  select * into v_existing from public.orders where idempotency_key = p->>'idempotency_key';
  if found then
    return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
      'reservation_expires_at', v_existing.reservation_expires_at, 'duplicate', true);
  end if;

  v_items := p->'items';
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'RB_EMPTY_CART: no items';
  end if;
  if jsonb_array_length(v_items) > 50 then
    raise exception 'RB_INVALID: too many lines';
  end if;

  -- 2. Payment method must be enabled
  select * into v_method from public.payment_methods where code = p->>'payment_method' and is_enabled;
  if not found then raise exception 'RB_PAYMENT_METHOD_UNAVAILABLE: %', p->>'payment_method'; end if;
  if v_method.charge_currency <> (p->>'currency') then
    raise exception 'RB_INVALID: currency % does not match the payment method currency %', p->>'currency', v_method.charge_currency;
  end if;
  v_expires := now() + make_interval(mins => v_method.reservation_minutes);

  -- 3. Customer (guest or signed in)
  insert into public.customers(email, full_name, phone, locale, marketing_opt_in, user_id)
  values (lower(p->>'email'), p->>'full_name', p->>'phone', coalesce(p->>'locale', 'en'),
          coalesce((p->>'marketing_opt_in')::boolean, false), nullif(p->>'user_id', '')::uuid)
  on conflict (email) do update
    set full_name = excluded.full_name,
        phone = excluded.phone,
        marketing_opt_in = public.customers.marketing_opt_in or excluded.marketing_opt_in,
        user_id = coalesce(public.customers.user_id, excluded.user_id)
  returning id into v_customer_id;

  v_order_number := 'RB' || to_char(now(), 'YY') || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders(
    id, order_number, idempotency_key, access_token_hash, customer_id, email, full_name, phone, locale,
    shipping_address, billing_address, status, payment_status, payment_method,
    currency, display_currency, fx_rate, subtotal_cents, discount_cents, shipping_cents, tax_cents, duties_cents,
    total_cents, total_eur_cents, discount_code, shipping_method_id, shipping_method_name, shipping_zone_code,
    incoterm, tax_breakdown, customer_note, reservation_expires_at, marketing_opt_in)
  values (
    v_order_id, v_order_number, p->>'idempotency_key', p->>'access_token_hash', v_customer_id,
    lower(p->>'email'), p->>'full_name', p->>'phone', coalesce(p->>'locale', 'en'),
    p->'shipping_address', p->'billing_address', 'awaiting_payment', 'pending', v_method.code,
    p->>'currency', coalesce(p->>'display_currency', p->>'currency'), coalesce((p->>'fx_rate')::numeric, 1),
    (p->>'subtotal_cents')::int, coalesce((p->>'discount_cents')::int, 0), coalesce((p->>'shipping_cents')::int, 0),
    coalesce((p->>'tax_cents')::int, 0), coalesce((p->>'duties_cents')::int, 0),
    (p->>'total_cents')::int, (p->>'total_eur_cents')::int,
    nullif(p->>'discount_code', ''), nullif(p->>'shipping_method_id', '')::uuid, p->>'shipping_method_name',
    p->>'shipping_zone_code', coalesce((p->>'incoterm')::public.incoterm, 'DAP'),
    coalesce(p->'tax_breakdown', '{}'::jsonb), nullif(p->>'customer_note', ''), v_expires,
    coalesce((p->>'marketing_opt_in')::boolean, false));

  -- 4. Lines. Ready-to-ship lines first, sorted by variant (lock order), then made-to-order.
  for v_item in
    select x.value from jsonb_array_elements(v_items) x
    left join public.product_variants pv on pv.id = (x.value->>'variant_id')::uuid
    left join public.products pp on pp.id = pv.product_id
    order by (pp.fulfilment_type = 'made_to_order'), (x.value->>'variant_id')
  loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'RB_INVALID: quantity'; end if;

    select * into v_variant from public.product_variants where id = (v_item->>'variant_id')::uuid and is_active;
    if not found then raise exception 'RB_PRODUCT_UNAVAILABLE: %', v_item->>'variant_id'; end if;
    select * into v_product from public.products where id = v_variant.product_id and status = 'published' for share;
    if not found then raise exception 'RB_PRODUCT_UNAVAILABLE: %', v_variant.sku; end if;

    if public.rb_effective_price_eur(v_product, v_variant) <> (v_item->>'unit_price_eur_cents')::int then
      raise exception 'RB_PRICE_CHANGED: %', v_variant.sku;
    end if;
    if (v_item->>'line_total_cents')::int <> (v_item->>'unit_price_cents')::int * v_qty - coalesce((v_item->>'discount_cents')::int, 0) then
      raise exception 'RB_INVALID: line total mismatch for %', v_variant.sku;
    end if;
    if v_item ? 'custom_measurements' and jsonb_typeof(v_item->'custom_measurements') = 'object' and not v_product.allows_custom_measurements then
      raise exception 'RB_INVALID: custom measurements not offered for %', v_variant.sku;
    end if;

    select storage_path into v_image from public.product_images
     where product_id = v_product.id order by (color is not distinct from v_variant.color) desc, sort_order limit 1;

    v_item_id := gen_random_uuid();

    if v_product.fulfilment_type = 'ready_to_ship' then
      -- Lock the stock row: concurrent checkouts for the same variant serialize here.
      select * into v_level from public.inventory_levels l
       where l.variant_id = v_variant.id and l.on_hand - l.reserved >= v_qty
       order by (l.location_id = public.rb_default_location()) desc
       limit 1
       for update;
      -- Re-check under the lock (the row may have changed while we waited).
      if not found or v_level.on_hand - v_level.reserved < v_qty then
        raise exception 'RB_OUT_OF_STOCK: %', v_variant.sku;
      end if;
      v_from := public.rb_add_working_days(v_today, coalesce(v_product.dispatch_days_min, (v_defaults->>'dispatch_days_min')::int, 1));
      v_to   := public.rb_add_working_days(v_today, coalesce(v_product.dispatch_days_max, (v_defaults->>'dispatch_days_max')::int, 3));
    else
      v_has_mto := true;
      if v_product.production_days_max is null then raise exception 'RB_PRODUCT_UNAVAILABLE: %', v_variant.sku; end if;
      v_week := public.rb_book_capacity(v_product.production_units * v_qty, public.rb_add_working_days(v_today, 1));
      if v_week is null then raise exception 'RB_NO_CAPACITY: %', v_variant.sku; end if;
      v_start := public.rb_add_working_days(greatest(public.rb_add_working_days(v_today, 1), v_week), 0);
      v_from := public.rb_add_working_days(v_start, coalesce(v_product.production_days_min, v_product.production_days_max));
      v_to   := public.rb_add_working_days(v_start, v_product.production_days_max);
    end if;

    insert into public.order_items(id, order_id, product_id, variant_id, product_name, sku, size, color, image_path,
      quantity, unit_price_cents, unit_price_eur_cents, discount_cents, line_total_cents, fulfilment_type,
      custom_measurements, hs_code, country_of_origin, weight_grams, estimated_dispatch_from, estimated_dispatch_to)
    values (v_item_id, v_order_id, v_product.id, v_variant.id, coalesce(v_product.name->>'en', v_variant.sku),
      v_variant.sku, v_variant.size, v_variant.color, v_image, v_qty,
      (v_item->>'unit_price_cents')::int, (v_item->>'unit_price_eur_cents')::int,
      coalesce((v_item->>'discount_cents')::int, 0), (v_item->>'line_total_cents')::int, v_product.fulfilment_type,
      case when jsonb_typeof(v_item->'custom_measurements') = 'object' then v_item->'custom_measurements' end,
      v_product.hs_code, v_product.country_of_manufacture, v_product.weight_grams, v_from, v_to);

    if v_product.fulfilment_type = 'ready_to_ship' then
      perform public.rb_inventory_apply(v_variant.id, v_level.location_id, 0, v_qty, 0, 0, 0, 'reservation',
        'order', v_order_id, v_order_number, null, 'checkout');
      insert into public.stock_reservations(order_id, order_item_id, variant_id, location_id, quantity, expires_at)
      values (v_order_id, v_item_id, v_variant.id, v_level.location_id, v_qty, v_expires);
    else
      insert into public.production_jobs(order_id, order_item_id, product_id, variant_id, quantity, units_reserved,
        week_start, status, estimated_start, estimated_completion, custom_measurements)
      values (v_order_id, v_item_id, v_product.id, v_variant.id, v_qty, v_product.production_units * v_qty,
        v_week, 'awaiting_payment', v_start, v_to,
        case when jsonb_typeof(v_item->'custom_measurements') = 'object' then v_item->'custom_measurements' end);
    end if;

    v_subtotal := v_subtotal + (v_item->>'line_total_cents')::int;
    v_order_from := greatest(v_order_from, v_from);
    v_order_to := greatest(v_order_to, v_to);
  end loop;

  if v_subtotal <> (p->>'subtotal_cents')::int then
    raise exception 'RB_INVALID: subtotal mismatch (% vs %)', v_subtotal, p->>'subtotal_cents';
  end if;

  -- 5. Discount code usage (atomic; respects max uses / once per customer)
  if nullif(p->>'discount_id', '') is not null then
    update public.discount_codes
       set uses_count = uses_count + 1
     where id = (p->>'discount_id')::uuid and is_active
       and (max_uses is null or uses_count < max_uses)
       and (starts_at is null or starts_at <= now())
       and (ends_at is null or ends_at > now())
    returning * into v_discount;
    if not found then raise exception 'RB_DISCOUNT_UNAVAILABLE: %', p->>'discount_code'; end if;
    if v_discount.once_per_customer and exists (
      select 1 from public.discount_redemptions where discount_id = v_discount.id and email = lower(p->>'email') and not is_void
    ) then
      raise exception 'RB_DISCOUNT_ALREADY_USED: %', v_discount.code;
    end if;
    insert into public.discount_redemptions(discount_id, order_id, email) values (v_discount.id, v_order_id, lower(p->>'email'));
    update public.orders set discount_id = v_discount.id where id = v_order_id;
  end if;

  update public.orders
     set has_made_to_order = v_has_mto, estimated_dispatch_from = v_order_from, estimated_dispatch_to = v_order_to
   where id = v_order_id;

  insert into public.payments(order_id, method_code, provider, amount_cents, currency, status)
  values (v_order_id, v_method.code, v_method.adapter, (p->>'total_cents')::int, p->>'currency', 'pending');

  insert into public.order_events(order_id, type, to_status, message, is_customer_visible, actor_label)
  values (v_order_id, 'status', 'awaiting_payment', 'Order placed', true, 'customer');

  perform public.rb_enqueue_email(lower(p->>'email'), 'order_confirmation', coalesce(p->>'locale', 'en'),
    '{}'::jsonb, v_order_id, 'order:' || v_order_id || ':confirmation');

  -- Recovered abandoned cart
  update public.abandoned_carts set recovered_order_id = v_order_id
   where email = lower(p->>'email') and recovered_order_id is null;

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_order_number,
    'reservation_expires_at', v_expires, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------------
-- CONFIRM PAYMENT — the only way an order becomes paid.
-- Called (a) by the card-gateway webhook handler after signature verification,
-- (b) by an administrator after verifying received money-transfer funds.
-- Idempotent: confirming an already-paid payment is a no-op.
-- ---------------------------------------------------------------------------
create or replace function public.rb_confirm_payment(
  p_payment_id uuid, p_received_amount int, p_received_currency text,
  p_provider_payment_id text, p_source text, p_actor uuid, p_actor_label text, p_note text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pay public.payments;
  o public.orders;
  r record;
  j record;
  v_level public.inventory_levels;
  v_issues text[] := '{}';
  v_week date;
  v_invoice text;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'RB_NOT_FOUND: payment'; end if;
  if pay.status = 'paid' then
    return jsonb_build_object('status', 'already_paid', 'order_id', pay.order_id);
  end if;
  if pay.status in ('refunded', 'partially_refunded') then
    raise exception 'RB_INVALID: payment is %', pay.status;
  end if;
  if p_received_amount is null or p_received_currency is null then
    raise exception 'RB_INVALID: received amount and currency are required';
  end if;
  if upper(p_received_currency) <> pay.currency then
    raise exception 'RB_AMOUNT_MISMATCH: received % but % is due', upper(p_received_currency), pay.currency;
  end if;
  if p_received_amount < pay.amount_cents then
    raise exception 'RB_AMOUNT_MISMATCH: received % % but % % is due', p_received_amount, pay.currency, pay.amount_cents, pay.currency;
  end if;

  select * into o from public.orders where id = pay.order_id for update;

  update public.payments
     set status = 'paid', paid_at = now(), received_amount_cents = p_received_amount,
         received_currency = upper(p_received_currency),
         provider_payment_id = coalesce(p_provider_payment_id, provider_payment_id),
         verified_by = p_actor, verified_by_label = coalesce(p_actor_label, p_source), verified_at = now(),
         verification_note = p_note
   where id = pay.id;

  -- Second successful payment for an order that is already paid: never touch stock again.
  if o.paid_at is not null then
    update public.orders set requires_attention = true,
      attention_reason = 'Duplicate payment received (' || coalesce(p_provider_payment_id, pay.id::text) || '). Refund the duplicate.'
     where id = o.id;
    insert into public.order_events(order_id, type, message, actor_id, actor_label)
    values (o.id, 'payment', 'Duplicate payment recorded; order was already paid', p_actor, coalesce(p_actor_label, p_source));
    return jsonb_build_object('status', 'duplicate_payment', 'order_id', o.id);
  end if;

  -- Commit stock: active reservations become sales.
  for r in select * from public.stock_reservations where order_id = o.id order by variant_id loop
    select * into v_level from public.inventory_levels where variant_id = r.variant_id and location_id = r.location_id for update;
    if r.status = 'active' then
      perform public.rb_inventory_apply(r.variant_id, r.location_id, -r.quantity, -r.quantity, r.quantity, 0, 0, 'sale',
        'order', o.id, o.order_number, p_actor, coalesce(p_actor_label, p_source));
      update public.stock_reservations set status = 'committed', resolved_at = now() where id = r.id;
    elsif r.status = 'released' then
      -- Reservation expired before the money arrived: take stock again if still available.
      if v_level.on_hand - v_level.reserved >= r.quantity then
        perform public.rb_inventory_apply(r.variant_id, r.location_id, -r.quantity, 0, r.quantity, 0, 0, 'sale',
          'order', o.id, o.order_number || ' (late payment)', p_actor, coalesce(p_actor_label, p_source));
        update public.stock_reservations set status = 'committed', resolved_at = now() where id = r.id;
      else
        v_issues := v_issues || ('Insufficient stock for ' || (select sku from public.product_variants where id = r.variant_id));
      end if;
    end if;
  end loop;

  -- Production: move jobs into the queue (re-book capacity if it was released).
  for j in select * from public.production_jobs where order_id = o.id order by week_start loop
    if j.capacity_released then
      v_week := public.rb_book_capacity(j.units_reserved, public.rb_add_working_days(public.rb_studio_today(), 1));
      if v_week is null then
        v_issues := v_issues || 'No production capacity available for a late-paid made-to-order item';
      else
        update public.production_jobs set week_start = v_week, capacity_released = false where id = j.id;
      end if;
    end if;
    update public.production_jobs set status = 'awaiting_production' where id = j.id and status in ('awaiting_payment', 'cancelled');
    insert into public.production_job_events(job_id, from_status, to_status, note, actor_id, actor_label)
    values (j.id, j.status, 'awaiting_production', 'Payment confirmed', p_actor, coalesce(p_actor_label, p_source));
  end loop;

  update public.products p set units_sold = p.units_sold + x.qty
    from (select product_id, sum(quantity) qty from public.order_items where order_id = o.id group by product_id) x
   where p.id = x.product_id;

  v_invoice := 'INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 6, '0');

  update public.orders
     set status = 'payment_confirmed', payment_status = 'paid', paid_at = now(), cancelled_at = null,
         invoice_number = coalesce(invoice_number, v_invoice),
         reservation_expires_at = null,
         requires_attention = requires_attention or coalesce(cardinality(v_issues), 0) > 0,
         attention_reason = case when coalesce(cardinality(v_issues), 0) > 0 then array_to_string(v_issues, '; ') else attention_reason end
   where id = o.id;

  -- Re-activate a discount redemption voided by expiry
  update public.discount_redemptions set is_void = false where order_id = o.id and is_void;
  if found then
    update public.discount_codes set uses_count = uses_count + 1 where id = o.discount_id;
  end if;

  insert into public.order_events(order_id, type, from_status, to_status, message, is_customer_visible, actor_id, actor_label)
  values (o.id, 'payment', o.status::text, 'payment_confirmed',
    'Payment confirmed (' || pay.method_code || ', ' || p_source || ')', true, p_actor, coalesce(p_actor_label, p_source));

  perform public.rb_enqueue_email(o.email, 'payment_confirmed', o.locale, '{}'::jsonb, o.id, 'order:' || o.id || ':paid');

  return jsonb_build_object('status', 'paid', 'order_id', o.id, 'issues', to_jsonb(v_issues));
end $$;

-- Card declined / payment attempt failed. The order stays open (customer may retry)
-- until its reservation expires.
create or replace function public.rb_fail_payment(p_payment_id uuid, p_reason text, p_status public.payment_status default 'failed')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pay public.payments;
begin
  if p_status not in ('failed', 'cancelled') then raise exception 'RB_INVALID: status'; end if;
  select * into pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'RB_NOT_FOUND: payment'; end if;
  if pay.status in ('paid', 'refunded', 'partially_refunded') then
    return jsonb_build_object('status', 'ignored', 'reason', 'payment already ' || pay.status);
  end if;
  update public.payments set status = p_status, failure_reason = left(p_reason, 500) where id = pay.id;
  insert into public.order_events(order_id, type, message, actor_label)
  values (pay.order_id, 'payment', 'Payment ' || p_status || ': ' || coalesce(left(p_reason, 200), ''), 'system');
  return jsonb_build_object('status', p_status);
end $$;

-- ---------------------------------------------------------------------------
-- CANCEL ORDER — releases reservations, production capacity and discount use.
-- If stock was already sold (paid order) it is returned to stock.
-- ---------------------------------------------------------------------------
create or replace function public.rb_cancel_order(
  p_order_id uuid, p_reason text, p_actor uuid, p_actor_label text, p_notify boolean default true
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  r record;
  j record;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'RB_NOT_FOUND: order'; end if;
  if o.status = 'cancelled' then return jsonb_build_object('status', 'already_cancelled'); end if;
  if o.status in ('shipped', 'delivered', 'returned') then
    raise exception 'RB_INVALID_TRANSITION: a % order cannot be cancelled; create a return instead', o.status;
  end if;

  for r in select * from public.stock_reservations where order_id = o.id and status in ('active', 'committed') order by variant_id loop
    perform 1 from public.inventory_levels where variant_id = r.variant_id and location_id = r.location_id for update;
    if r.status = 'active' then
      perform public.rb_inventory_apply(r.variant_id, r.location_id, 0, -r.quantity, 0, 0, 0, 'reservation_released',
        'order', o.id, o.order_number || ': ' || coalesce(p_reason, 'cancelled'), p_actor, p_actor_label);
    else
      perform public.rb_inventory_apply(r.variant_id, r.location_id, r.quantity, 0, -r.quantity, 0, 0, 'cancellation_restocked',
        'order', o.id, o.order_number || ': ' || coalesce(p_reason, 'cancelled'), p_actor, p_actor_label);
    end if;
    update public.stock_reservations set status = 'released', resolved_at = now() where id = r.id;
  end loop;

  for j in select * from public.production_jobs where order_id = o.id and not capacity_released order by week_start loop
    if j.status in ('awaiting_payment', 'awaiting_production') then
      perform 1 from public.production_weeks where week_start = j.week_start for update;
      perform public.rb_release_capacity(j.week_start, j.units_reserved);
      update public.production_jobs set capacity_released = true where id = j.id;
    end if;
    update public.production_jobs set status = 'cancelled' where id = j.id;
  end loop;

  if o.paid_at is not null then
    update public.products p set units_sold = greatest(0, p.units_sold - x.qty)
      from (select product_id, sum(quantity) qty from public.order_items where order_id = o.id group by product_id) x
     where p.id = x.product_id;
  end if;

  if o.discount_id is not null then
    update public.discount_redemptions set is_void = true where order_id = o.id and not is_void;
    if found then
      update public.discount_codes set uses_count = greatest(0, uses_count - 1) where id = o.discount_id;
    end if;
  end if;

  update public.payments set status = 'cancelled'
   where order_id = o.id and status in ('pending', 'processing', 'failed');

  update public.orders
     set status = 'cancelled', cancelled_at = now(), reservation_expires_at = null,
         payment_status = case when payment_status in ('pending', 'processing', 'failed') then 'cancelled' else payment_status end,
         requires_attention = case when o.payment_status = 'paid' and o.refunded_cents < o.total_cents then true else requires_attention end,
         attention_reason = case when o.payment_status = 'paid' and o.refunded_cents < o.total_cents
                                 then 'Cancelled after payment: issue a refund' else attention_reason end
   where id = o.id;

  insert into public.order_events(order_id, type, from_status, to_status, message, is_customer_visible, actor_id, actor_label)
  values (o.id, 'status', o.status::text, 'cancelled', coalesce(p_reason, 'Cancelled'), true, p_actor, coalesce(p_actor_label, 'system'));

  if p_notify then
    perform public.rb_enqueue_email(o.email, 'order_cancelled', o.locale, jsonb_build_object('reason', p_reason), o.id,
      'order:' || o.id || ':cancelled');
  end if;
  return jsonb_build_object('status', 'cancelled');
end $$;

-- Cancels unpaid orders whose reservation window has passed. Orders where the
-- customer already submitted a transfer reference (payment 'processing') are
-- kept and flagged for manual follow-up instead of being cancelled.
create or replace function public.rb_expire_reservations() returns int
language plpgsql security definer set search_path = public as $$
declare
  o record;
  n int := 0;
begin
  for o in
    select id from public.orders
     where status = 'awaiting_payment' and reservation_expires_at < now()
       and not exists (select 1 from public.payments where order_id = orders.id and status in ('processing', 'paid'))
     order by reservation_expires_at
     limit 200
     for update skip locked
  loop
    perform public.rb_cancel_order(o.id, 'Payment was not received in time', null, 'system', true);
    n := n + 1;
  end loop;

  update public.orders o
     set requires_attention = true, attention_reason = 'Transfer reference submitted: verify received funds'
   where o.status = 'awaiting_payment' and o.reservation_expires_at < now() and not o.requires_attention
     and exists (select 1 from public.payments where order_id = o.id and status = 'processing');
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- ORDER STATUS changes (fulfilment flow). Payment-dependent statuses require a
-- paid order; cancellation goes through rb_cancel_order.
-- ---------------------------------------------------------------------------
create or replace function public.rb_set_order_status(
  p_order_id uuid, p_status public.order_status, p_note text, p_actor uuid, p_actor_label text, p_notify boolean default true
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  v_email_template text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'RB_NOT_FOUND: order'; end if;
  if o.status = p_status then return jsonb_build_object('status', 'unchanged'); end if;
  if p_status = 'cancelled' then
    return public.rb_cancel_order(p_order_id, p_note, p_actor, p_actor_label, p_notify);
  end if;
  if o.status = 'cancelled' then
    raise exception 'RB_INVALID_TRANSITION: cancelled orders cannot be reopened';
  end if;
  if p_status in ('payment_confirmed', 'processing', 'in_production', 'quality_control', 'ready_for_dispatch', 'shipped', 'delivered')
     and o.payment_status not in ('paid', 'partially_refunded') then
    raise exception 'RB_NOT_PAID: order % is not paid', o.order_number;
  end if;
  if p_status in ('new', 'awaiting_payment') and o.payment_status = 'paid' then
    raise exception 'RB_INVALID_TRANSITION: a paid order cannot return to %', p_status;
  end if;
  if p_status = 'returned' and o.status not in ('shipped', 'delivered') then
    raise exception 'RB_INVALID_TRANSITION: only shipped or delivered orders can be marked returned';
  end if;

  update public.orders
     set status = p_status,
         shipped_at = case when p_status = 'shipped' then coalesce(shipped_at, now()) else shipped_at end,
         delivered_at = case when p_status = 'delivered' then coalesce(delivered_at, now()) else delivered_at end
   where id = o.id;

  update public.production_jobs set status = 'shipped' where order_id = o.id and p_status = 'shipped'
     and status in ('ready_for_dispatch', 'quality_control', 'finishing', 'sewing', 'cutting', 'awaiting_production');
  update public.production_jobs set status = 'completed', completed_at = coalesce(completed_at, now())
   where order_id = o.id and p_status = 'delivered' and status <> 'cancelled';

  insert into public.order_events(order_id, type, from_status, to_status, message, is_customer_visible, actor_id, actor_label)
  values (o.id, 'status', o.status::text, p_status::text, p_note, true, p_actor, coalesce(p_actor_label, 'system'));

  v_email_template := case p_status
    when 'in_production' then 'production_started'
    when 'shipped' then 'order_shipped'
    when 'delivered' then 'order_delivered'
    else null end;
  if p_notify and v_email_template is not null then
    perform public.rb_enqueue_email(o.email, v_email_template, o.locale, '{}'::jsonb, o.id, 'order:' || o.id || ':' || p_status);
  end if;
  return jsonb_build_object('status', p_status);
end $$;

-- Production job status; keeps the order status in step with production.
create or replace function public.rb_set_production_status(
  p_job_id uuid, p_status public.production_status, p_note text, p_actor uuid, p_actor_label text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  j public.production_jobs;
  o public.orders;
  v_min_rank int;
  v_rank int;
  v_order_target public.order_status;
begin
  select * into j from public.production_jobs where id = p_job_id for update;
  if not found then raise exception 'RB_NOT_FOUND: production job'; end if;
  select * into o from public.orders where id = j.order_id for update;
  if j.status = p_status then return jsonb_build_object('status', 'unchanged'); end if;
  if p_status in ('awaiting_payment', 'cancelled') then
    raise exception 'RB_INVALID_TRANSITION: use order cancellation';
  end if;
  if o.payment_status not in ('paid', 'partially_refunded') then
    raise exception 'RB_NOT_PAID: production cannot start before payment is confirmed';
  end if;

  update public.production_jobs
     set status = p_status,
         production_notes = case when p_note is not null and p_note <> '' then
           concat_ws(E'\n', production_notes, to_char(now(), 'YYYY-MM-DD') || ': ' || p_note) else production_notes end,
         started_at = case when p_status in ('cutting', 'sewing', 'finishing') then coalesce(started_at, now()) else started_at end,
         completed_at = case when p_status in ('ready_for_dispatch', 'completed') then coalesce(completed_at, now()) else completed_at end
   where id = j.id;
  insert into public.production_job_events(job_id, from_status, to_status, note, actor_id, actor_label)
  values (j.id, j.status, p_status, p_note, p_actor, p_actor_label);

  -- Order follows the least advanced job.
  select min(case status
      when 'awaiting_production' then 1 when 'cutting' then 2 when 'sewing' then 2 when 'finishing' then 2
      when 'quality_control' then 3 when 'ready_for_dispatch' then 4 when 'shipped' then 5 when 'completed' then 5 else 0 end),
      max(case when status in ('cutting', 'sewing', 'finishing', 'quality_control', 'ready_for_dispatch') then 1 else 0 end)
    into v_min_rank, v_rank
    from public.production_jobs where order_id = o.id and status <> 'cancelled';

  v_order_target := case
    when v_min_rank >= 4 then 'ready_for_dispatch'
    when v_min_rank = 3 then 'quality_control'
    when v_rank = 1 then 'in_production'
    else null end;

  if v_order_target is not null and o.status in ('payment_confirmed', 'processing', 'in_production', 'quality_control')
     and o.status <> v_order_target then
    perform public.rb_set_order_status(o.id, v_order_target, 'Production: ' || p_status, p_actor, p_actor_label, true);
  end if;
  return jsonb_build_object('status', p_status);
end $$;

-- ---------------------------------------------------------------------------
-- REFUNDS (card refunds are executed at the gateway first; manual refunds are
-- recorded after the money has been sent back). Issues a credit note number.
-- ---------------------------------------------------------------------------
create or replace function public.rb_record_refund(
  p_order_id uuid, p_amount int, p_reason text, p_method text, p_status text,
  p_provider_refund_id text, p_external_reference text, p_return_id uuid, p_actor uuid, p_actor_label text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  pay public.payments;
  v_refund_id uuid;
  v_credit text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'RB_NOT_FOUND: order'; end if;
  if o.payment_status not in ('paid', 'partially_refunded') then
    raise exception 'RB_NOT_PAID: only paid orders can be refunded';
  end if;
  if p_amount <= 0 or o.refunded_cents + p_amount > o.total_cents then
    raise exception 'RB_INVALID: refund exceeds the amount paid (% already refunded of %)', o.refunded_cents, o.total_cents;
  end if;
  if p_method not in ('provider', 'manual') or p_status not in ('pending', 'succeeded', 'failed') then
    raise exception 'RB_INVALID: refund method/status';
  end if;
  select * into pay from public.payments where order_id = o.id and status in ('paid', 'partially_refunded')
   order by paid_at limit 1 for update;

  if p_provider_refund_id is not null and exists (select 1 from public.refunds where provider_refund_id = p_provider_refund_id) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  insert into public.refunds(order_id, payment_id, return_id, amount_cents, currency, reason, method, status,
    provider_refund_id, external_reference, created_by, created_by_label)
  values (o.id, pay.id, p_return_id, p_amount, o.currency, p_reason, p_method, p_status,
    p_provider_refund_id, p_external_reference, p_actor, p_actor_label)
  returning id into v_refund_id;

  if p_status = 'succeeded' then
    perform public.rb_complete_refund(v_refund_id, true, null);
  end if;
  select credit_note_number into v_credit from public.refunds where id = v_refund_id;
  return jsonb_build_object('refund_id', v_refund_id, 'credit_note_number', v_credit, 'status', p_status);
end $$;

create or replace function public.rb_complete_refund(p_refund_id uuid, p_succeeded boolean, p_error text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  rf public.refunds;
  o public.orders;
  v_new_total int;
begin
  select * into rf from public.refunds where id = p_refund_id for update;
  if rf.status = 'succeeded' and rf.completed_at is not null then return; end if;
  if not p_succeeded then
    update public.refunds set status = 'failed', completed_at = now(), reason = reason || coalesce(' | ' || p_error, '') where id = rf.id;
    return;
  end if;
  select * into o from public.orders where id = rf.order_id for update;
  v_new_total := o.refunded_cents + rf.amount_cents;
  if v_new_total > o.total_cents then raise exception 'RB_INVALID: refund exceeds paid amount'; end if;

  update public.refunds set status = 'succeeded', completed_at = now(),
         credit_note_number = coalesce(credit_note_number,
           'CN-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.credit_note_number_seq')::text, 6, '0'))
   where id = rf.id;
  update public.orders
     set refunded_cents = v_new_total,
         payment_status = case when v_new_total >= total_cents then 'refunded' else 'partially_refunded' end,
         requires_attention = case when attention_reason like 'Cancelled after payment%' and v_new_total >= total_cents then false else requires_attention end
   where id = o.id;
  if rf.payment_id is not null then
    update public.payments set refunded_cents = refunded_cents + rf.amount_cents,
           status = case when refunded_cents + rf.amount_cents >= amount_cents then 'refunded' else 'partially_refunded' end
     where id = rf.payment_id;
  end if;
  insert into public.order_events(order_id, type, message, is_customer_visible, actor_id, actor_label)
  values (o.id, 'payment', 'Refund of ' || to_char(rf.amount_cents / 100.0, 'FM999999990.00') || ' ' || rf.currency || ' issued', true,
    rf.created_by, rf.created_by_label);
  perform public.rb_enqueue_email(o.email, 'refund_issued', o.locale,
    jsonb_build_object('amount_cents', rf.amount_cents, 'currency', rf.currency), o.id, 'refund:' || rf.id);
end $$;

-- ---------------------------------------------------------------------------
-- RETURNS: restock an inspected item (idempotent per return item).
-- ---------------------------------------------------------------------------
create or replace function public.rb_restock_return_item(p_return_item_id uuid, p_actor uuid, p_actor_label text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ri public.return_items;
  oi public.order_items;
  rr public.return_requests;
  v_loc uuid := public.rb_default_location();
begin
  select * into ri from public.return_items where id = p_return_item_id for update;
  if not found then raise exception 'RB_NOT_FOUND: return item'; end if;
  if ri.restocked_at is not null then return jsonb_build_object('status', 'already_restocked'); end if;
  select * into rr from public.return_requests where id = ri.return_id;
  if rr.status not in ('received', 'refunded', 'closed') then
    raise exception 'RB_INVALID_TRANSITION: mark the return as received before restocking';
  end if;
  select * into oi from public.order_items where id = ri.order_item_id;
  if oi.variant_id is null then raise exception 'RB_INVALID: variant no longer exists'; end if;

  insert into public.inventory_levels(variant_id, location_id) values (oi.variant_id, v_loc) on conflict do nothing;
  perform 1 from public.inventory_levels where variant_id = oi.variant_id and location_id = v_loc for update;
  perform public.rb_inventory_apply(oi.variant_id, v_loc, ri.quantity, 0, 0, ri.quantity, 0, 'return_restocked',
    'return', rr.id, rr.return_number, p_actor, p_actor_label);
  update public.return_items set restock = true, restocked_at = now() where id = ri.id;
  return jsonb_build_object('status', 'restocked');
end $$;

create or replace function public.rb_next_return_number() returns text
language sql security definer set search_path = public as $$
  select 'RET-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.return_number_seq')::text, 5, '0')
$$;

-- ---------------------------------------------------------------------------
-- Payment notification de-duplication. Returns true only the first time a
-- (provider, event_id) pair is seen.
-- ---------------------------------------------------------------------------
create or replace function public.rb_record_payment_event(
  p_provider text, p_event_id text, p_event_type text, p_signature_valid boolean, p_payload jsonb, p_payment_id uuid
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.payment_events(provider, event_id, event_type, signature_valid, payload, payment_id)
  values (p_provider, p_event_id, p_event_type, p_signature_valid, p_payload, p_payment_id);
  return true;
exception when unique_violation then
  return false;
end $$;

-- ---------------------------------------------------------------------------
-- Link a confirmed auth account to its customer record (and past guest orders).
-- ---------------------------------------------------------------------------
create or replace function public.rb_link_customer_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null and new.email is not null then
    insert into public.customers(email, user_id, full_name)
    values (lower(new.email), new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
    on conflict (email) do update set user_id = coalesce(public.customers.user_id, excluded.user_id);
  end if;
  return new;
end $$;

create trigger trg_auth_link_customer
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.rb_link_customer_account();

-- ---------------------------------------------------------------------------
-- Dashboard metrics (admin only; checked in function).
-- ---------------------------------------------------------------------------
create or replace function public.rb_dashboard_metrics(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
begin
  if not public.rb_is_admin() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'RB_FORBIDDEN';
  end if;
  with paid as (
    select * from public.orders where paid_at between p_from and p_to and status <> 'cancelled'
  )
  select jsonb_build_object(
    'revenue_eur_cents', coalesce((select sum(total_eur_cents - round(refunded_cents / nullif(fx_rate, 0))) from paid), 0),
    'orders_paid', (select count(*) from paid),
    'average_order_eur_cents', coalesce((select round(avg(total_eur_cents)) from paid), 0),
    'units_sold', coalesce((select sum(oi.quantity) from public.order_items oi join paid on paid.id = oi.order_id), 0),
    'orders_today', (select count(*) from public.orders where created_at >= date_trunc('day', now())),
    'pending_payment', (select count(*) from public.orders where status = 'awaiting_payment'),
    'to_fulfil', (select count(*) from public.orders where status in ('payment_confirmed', 'processing', 'in_production', 'quality_control', 'ready_for_dispatch')),
    'ready_to_ship', (select count(*) from public.orders where status = 'ready_for_dispatch'),
    'needs_attention', (select count(*) from public.orders where requires_attention),
    'transfers_to_verify', (select count(*) from public.payments where status = 'processing'),
    'returns_open', (select count(*) from public.return_requests where status in ('requested', 'approved', 'in_transit', 'received')),
    'production_open', (select count(*) from public.production_jobs where status in ('awaiting_production', 'cutting', 'sewing', 'finishing', 'quality_control')),
    'best_sellers', coalesce((select jsonb_agg(x) from (
        select oi.product_name as name, sum(oi.quantity) as units, sum(round(oi.line_total_cents / nullif(paid.fx_rate, 0))) as revenue_eur_cents
          from public.order_items oi join paid on paid.id = oi.order_id
         group by oi.product_name order by units desc limit 8) x), '[]'::jsonb),
    'best_sizes', coalesce((select jsonb_agg(x) from (
        select oi.size, sum(oi.quantity) as units from public.order_items oi join paid on paid.id = oi.order_id
         group by oi.size order by units desc limit 10) x), '[]'::jsonb),
    'revenue_by_country', coalesce((select jsonb_agg(x) from (
        select shipping_address->>'country' as country, count(*) as orders, sum(total_eur_cents) as revenue_eur_cents
          from paid group by 1 order by revenue_eur_cents desc limit 20) x), '[]'::jsonb),
    'by_payment_method', coalesce((select jsonb_agg(x) from (
        select payment_method as method, count(*) as orders, sum(total_eur_cents) as revenue_eur_cents
          from paid group by 1 order by 3 desc) x), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(x order by x.day) from (
        select date_trunc('day', paid_at)::date as day, count(*) as orders, sum(total_eur_cents) as revenue_eur_cents
          from paid group by 1) x), '[]'::jsonb),
    'production_by_week', coalesce((select jsonb_agg(x order by x.week_start) from (
        select w.week_start, w.used_units,
               coalesce(w.capacity_units, (public.rb_setting('production')->>'weekly_capacity_units')::int, 0) as capacity_units
          from public.production_weeks w where w.week_start >= public.rb_week_start(public.rb_studio_today())
         order by w.week_start limit 8) x), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_agg(x) from (
        select v.sku, p.name->>'en' as name, v.size, v.color, (l.on_hand - l.reserved) as available
          from public.inventory_levels l
          join public.product_variants v on v.id = l.variant_id
          join public.products p on p.id = v.product_id
         where p.status = 'published' and p.fulfilment_type = 'ready_to_ship' and v.is_active
           and (l.on_hand - l.reserved) <= coalesce(l.low_stock_threshold, (public.rb_setting('inventory')->>'low_stock_threshold')::int, 1)
         order by available, v.sku limit 25) x), '[]'::jsonb)
  ) into v;
  return v;
end $$;
