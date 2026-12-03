-- =============================================================================
-- RONA BYTYQI — 0002 Commerce: customers, shipping, tax, discounts, orders,
-- payments, production jobs, shipments, returns.
-- =============================================================================

create type public.order_status as enum (
  'new', 'awaiting_payment', 'payment_confirmed', 'processing', 'in_production',
  'quality_control', 'ready_for_dispatch', 'shipped', 'delivered', 'cancelled', 'returned'
);
create type public.payment_status as enum (
  'pending', 'processing', 'paid', 'failed', 'cancelled', 'refunded', 'partially_refunded'
);
create type public.production_status as enum (
  'awaiting_payment', 'awaiting_production', 'cutting', 'sewing', 'finishing',
  'quality_control', 'ready_for_dispatch', 'shipped', 'completed', 'cancelled'
);
create type public.payment_kind as enum ('card', 'manual_transfer');
create type public.incoterm as enum ('DAP', 'DDP');
create type public.shipment_status as enum (
  'pending', 'label_created', 'in_transit', 'out_for_delivery', 'delivered', 'exception', 'returned_to_sender'
);
create type public.return_status as enum (
  'requested', 'approved', 'rejected', 'in_transit', 'received', 'refunded', 'closed'
);
create type public.discount_type as enum ('percent', 'fixed', 'free_shipping');

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create table public.customers (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid unique references auth.users(id) on delete set null,
  email             citext not null unique,
  full_name         text not null default '',
  phone             text,
  locale            text not null default 'en',
  marketing_opt_in  boolean not null default false,
  notes             text,                -- internal
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger trg_customers_updated before update on public.customers
  for each row execute function public.rb_touch_updated_at();

create table public.addresses (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers(id) on delete cascade,
  label        text,
  full_name    text not null,
  phone        text,
  country      char(2) not null check (country ~ '^[A-Z]{2}$'),
  region       text,
  city         text not null,
  postal_code  text,
  line1        text not null,
  line2        text,
  is_default   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index addresses_customer_idx on public.addresses(customer_id);

create table public.wishlist_items (
  customer_id  uuid not null references public.customers(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (customer_id, product_id)
);

-- Current customer row for the signed-in user.
create or replace function public.rb_current_customer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.customers where user_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Shipping configuration (no prices are seeded — the owner enters real rates)
-- ---------------------------------------------------------------------------
create table public.shipping_zones (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,
  name              text not null,
  countries         char(2)[] not null default '{}',   -- ISO-3166 alpha-2; Kosovo = XK
  is_rest_of_world  boolean not null default false,
  default_incoterm  public.incoterm not null default 'DAP',
  sort_order        int not null default 0,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index shipping_zones_one_row on public.shipping_zones(is_rest_of_world) where is_rest_of_world;
create trigger trg_shipping_zones_updated before update on public.shipping_zones
  for each row execute function public.rb_touch_updated_at();

create table public.shipping_methods (
  id                    uuid primary key default gen_random_uuid(),
  zone_id               uuid not null references public.shipping_zones(id) on delete cascade,
  code                  text not null,                 -- 'standard' | 'express' | custom
  name                  jsonb not null,
  carrier               text not null default 'manual', -- 'dhl' | 'fedex' | 'ups' | 'tnt' | 'post' | 'manual' ...
  -- Pricing (EUR cents): flat price, optionally overridden by weight tiers [{ "max_grams": 2000, "price_cents": 3500 }]
  price_cents           int check (price_cents is null or price_cents >= 0),
  weight_tiers          jsonb not null default '[]'::jsonb,
  free_over_cents       int check (free_over_cents is null or free_over_cents >= 0),
  min_delivery_days     int check (min_delivery_days is null or min_delivery_days >= 0),
  max_delivery_days     int check (max_delivery_days is null or max_delivery_days >= 0),
  incoterm              public.incoterm,               -- null = zone default
  is_active             boolean not null default true,
  sort_order            int not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (zone_id, code)
);
create trigger trg_shipping_methods_updated before update on public.shipping_methods
  for each row execute function public.rb_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Tax & customs configuration (no rates are hardcoded; entered and reviewed by
-- the owner with professional advice). Every order stores the rule snapshot.
-- ---------------------------------------------------------------------------
create table public.tax_rules (
  id                       uuid primary key default gen_random_uuid(),
  code                     text not null unique,
  name                     text not null,
  scope                    text not null check (scope in ('domestic', 'export')),
  countries                char(2)[] not null default '{}',  -- empty + is_fallback = everything else
  is_fallback              boolean not null default false,
  incoterm                 public.incoterm not null default 'DAP',
  -- Domestic VAT (Kosovo) or, for DDP/IOSS, import VAT collected at checkout.
  vat_rate_percent         numeric(5,2) check (vat_rate_percent is null or vat_rate_percent between 0 and 100),
  use_country_vat_rates    boolean not null default false,    -- use tax_country_rates for the destination
  prices_include_vat       boolean not null default false,
  vat_applies_to_shipping  boolean not null default true,
  -- Customs duty (DDP only)
  duty_rate_percent        numeric(5,2) check (duty_rate_percent is null or duty_rate_percent between 0 and 100),
  duty_de_minimis_cents    int,                               -- goods value under which no duty applies
  duty_applies_to_shipping boolean not null default false,
  -- EU IOSS (consignments up to the threshold, collected via an IOSS intermediary)
  ioss_enabled             boolean not null default false,
  ioss_threshold_cents     int not null default 15000,
  ioss_number              text,
  customer_notice          jsonb not null default '{}'::jsonb, -- shown at checkout
  requires_professional_review boolean not null default true,
  reviewed_at              timestamptz,
  reviewed_note            text,
  is_active                boolean not null default false,
  sort_order               int not null default 0,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create trigger trg_tax_rules_updated before update on public.tax_rules
  for each row execute function public.rb_touch_updated_at();

create table public.tax_country_rates (
  country           char(2) primary key check (country ~ '^[A-Z]{2}$'),
  vat_rate_percent  numeric(5,2) not null check (vat_rate_percent between 0 and 100),
  source            text,
  updated_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Discounts
-- ---------------------------------------------------------------------------
create table public.discount_codes (
  id                 uuid primary key default gen_random_uuid(),
  code               citext not null unique check (code ~ '^[A-Za-z0-9_-]{3,40}$'),
  description        text,
  type               public.discount_type not null,
  value              int not null default 0 check (value >= 0),  -- percent (1-100) or EUR cents
  min_subtotal_cents int not null default 0,
  starts_at          timestamptz,
  ends_at            timestamptz,
  max_uses           int check (max_uses is null or max_uses > 0),
  uses_count         int not null default 0,
  once_per_customer  boolean not null default false,
  product_ids        uuid[] not null default '{}',
  category_ids       uuid[] not null default '{}',
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (type <> 'percent' or value between 1 and 100)
);
create trigger trg_discount_codes_updated before update on public.discount_codes
  for each row execute function public.rb_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Payment methods (each independently enabled/disabled; all start disabled)
-- ---------------------------------------------------------------------------
create table public.payment_methods (
  code             text primary key,                -- 'card' | 'western_union' | 'moneygram' | 'ria'
  kind             public.payment_kind not null,
  adapter          text not null,                   -- implementation module, e.g. 'bank_hpp', 'manual_transfer'
  display_name     jsonb not null,
  description      jsonb not null default '{}'::jsonb,
  instructions     jsonb not null default '{}'::jsonb,  -- manual transfer: approved receiving details (entered by owner)
  charge_currency  char(3) not null default 'EUR',
  reservation_minutes int not null default 30 check (reservation_minutes between 5 and 20160),
  config           jsonb not null default '{}'::jsonb,  -- non-secret options only; secrets live in env vars
  is_enabled       boolean not null default false,
  sort_order       int not null default 0,
  updated_at       timestamptz not null default now()
);
create trigger trg_payment_methods_updated before update on public.payment_methods
  for each row execute function public.rb_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create sequence public.order_number_seq start 1001;
create sequence public.invoice_number_seq start 1;
create sequence public.credit_note_number_seq start 1;
create sequence public.return_number_seq start 1;

create table public.orders (
  id                      uuid primary key default gen_random_uuid(),
  order_number            text not null unique,
  idempotency_key         text not null unique,
  access_token_hash       text not null,       -- sha256 of the guest order-access token
  customer_id             uuid references public.customers(id) on delete set null,
  email                   citext not null,
  full_name               text not null,
  phone                   text not null,
  locale                  text not null default 'en',
  shipping_address        jsonb not null,
  billing_address         jsonb,
  status                  public.order_status not null default 'new',
  payment_status          public.payment_status not null default 'pending',
  payment_method          text not null references public.payment_methods(code),
  -- Totals in the charged currency (minor units)
  currency                char(3) not null,
  display_currency        char(3) not null,
  fx_rate                 numeric(18,8) not null default 1,  -- EUR -> currency at order time
  subtotal_cents          int not null check (subtotal_cents >= 0),
  discount_cents          int not null default 0 check (discount_cents >= 0),
  shipping_cents          int not null default 0 check (shipping_cents >= 0),
  tax_cents               int not null default 0 check (tax_cents >= 0),
  duties_cents            int not null default 0 check (duties_cents >= 0),
  total_cents             int not null check (total_cents >= 0),
  total_eur_cents         int not null check (total_eur_cents >= 0),
  refunded_cents          int not null default 0 check (refunded_cents >= 0),
  discount_code           citext,
  discount_id             uuid references public.discount_codes(id) on delete set null,
  shipping_method_id      uuid references public.shipping_methods(id) on delete set null,
  shipping_method_name    text,
  shipping_zone_code      text,
  incoterm                public.incoterm not null default 'DAP',
  tax_breakdown           jsonb not null default '{}'::jsonb,   -- audit snapshot of rules and rates applied
  has_made_to_order       boolean not null default false,
  estimated_dispatch_from date,
  estimated_dispatch_to   date,
  reservation_expires_at  timestamptz,
  requires_attention      boolean not null default false,
  attention_reason        text,
  customer_note           text,
  invoice_number          text unique,
  tracking_summary        text,
  marketing_opt_in        boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  paid_at                 timestamptz,
  shipped_at              timestamptz,
  delivered_at            timestamptz,
  cancelled_at            timestamptz,
  check (total_cents = subtotal_cents - discount_cents + shipping_cents + tax_cents + duties_cents)
);
create index orders_created_idx on public.orders(created_at desc);
create index orders_status_idx on public.orders(status);
create index orders_payment_status_idx on public.orders(payment_status);
create index orders_customer_idx on public.orders(customer_id);
create index orders_email_idx on public.orders(email);
create index orders_expiry_idx on public.orders(reservation_expires_at) where status = 'awaiting_payment';
create trigger trg_orders_updated before update on public.orders
  for each row execute function public.rb_touch_updated_at();

create table public.order_items (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders(id) on delete cascade,
  product_id            uuid references public.products(id) on delete set null,
  variant_id            uuid references public.product_variants(id) on delete set null,
  product_name          text not null,
  sku                   text not null,
  size                  text not null,
  color                 text not null,
  image_path            text,
  quantity              int not null check (quantity > 0),
  unit_price_cents      int not null check (unit_price_cents >= 0),   -- charged currency
  unit_price_eur_cents  int not null check (unit_price_eur_cents >= 0),
  discount_cents        int not null default 0,
  line_total_cents      int not null,
  fulfilment_type       public.fulfilment_type not null,
  custom_measurements   jsonb,
  hs_code               text,
  country_of_origin     char(2),
  weight_grams          int,
  estimated_dispatch_from date,
  estimated_dispatch_to   date,
  returned_quantity     int not null default 0,
  created_at            timestamptz not null default now()
);
create index order_items_order_idx on public.order_items(order_id);
create index order_items_product_idx on public.order_items(product_id);

-- Customer-visible and internal order history (status changes, notes, notifications).
create table public.order_events (
  id                   bigint generated always as identity primary key,
  order_id             uuid not null references public.orders(id) on delete cascade,
  type                 text not null,          -- 'status' | 'note' | 'payment' | 'shipment' | 'email' | 'system'
  from_status          text,
  to_status            text,
  message              text,
  is_customer_visible  boolean not null default false,
  actor_id             uuid references auth.users(id) on delete set null,
  actor_label          text,
  created_at           timestamptz not null default now()
);
create index order_events_order_idx on public.order_events(order_id, created_at);

-- Ready-to-ship stock reservations held while payment is pending.
create table public.stock_reservations (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders(id) on delete cascade,
  order_item_id  uuid not null references public.order_items(id) on delete cascade,
  variant_id     uuid not null references public.product_variants(id),
  location_id    uuid not null references public.inventory_locations(id),
  quantity       int not null check (quantity > 0),
  status         text not null default 'active' check (status in ('active', 'committed', 'released')),
  expires_at     timestamptz,
  created_at     timestamptz not null default now(),
  resolved_at    timestamptz
);
create index stock_reservations_order_idx on public.stock_reservations(order_id);
create index stock_reservations_active_idx on public.stock_reservations(variant_id) where status = 'active';

-- Made-to-order production jobs (one per order item; quantity pieces).
create table public.production_jobs (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders(id) on delete cascade,
  order_item_id         uuid not null unique references public.order_items(id) on delete cascade,
  product_id            uuid references public.products(id) on delete set null,
  variant_id            uuid references public.product_variants(id) on delete set null,
  quantity              int not null,
  units_reserved        int not null,
  week_start            date not null references public.production_weeks(week_start),
  status                public.production_status not null default 'awaiting_payment',
  capacity_released     boolean not null default false,
  estimated_start       date not null,
  estimated_completion  date not null,
  custom_measurements   jsonb,
  production_notes      text,
  assigned_to           text,
  started_at            timestamptz,
  completed_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index production_jobs_status_idx on public.production_jobs(status, week_start);
create trigger trg_production_jobs_updated before update on public.production_jobs
  for each row execute function public.rb_touch_updated_at();

create table public.production_job_events (
  id           bigint generated always as identity primary key,
  job_id       uuid not null references public.production_jobs(id) on delete cascade,
  from_status  public.production_status,
  to_status    public.production_status not null,
  note         text,
  actor_id     uuid references auth.users(id) on delete set null,
  actor_label  text,
  created_at   timestamptz not null default now()
);

create table public.discount_redemptions (
  id           bigint generated always as identity primary key,
  discount_id  uuid not null references public.discount_codes(id) on delete cascade,
  order_id     uuid not null unique references public.orders(id) on delete cascade,
  email        citext not null,
  is_void      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index discount_redemptions_email_idx on public.discount_redemptions(discount_id, email) where not is_void;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create table public.payments (
  id                      uuid primary key default gen_random_uuid(),
  order_id                uuid not null references public.orders(id) on delete cascade,
  method_code             text not null references public.payment_methods(code),
  provider                text not null,                  -- adapter id
  provider_payment_id     text,                           -- gateway transaction / session id
  customer_reference      text,                           -- e.g. MTCN / transfer reference entered by customer
  customer_reference_at   timestamptz,
  amount_cents            int not null check (amount_cents >= 0),
  currency                char(3) not null,
  status                  public.payment_status not null default 'pending',
  received_amount_cents   int,
  received_currency       char(3),
  fee_cents               int,
  refunded_cents          int not null default 0,
  failure_reason          text,
  verified_by             uuid references auth.users(id) on delete set null,
  verified_by_label       text,
  verified_at             timestamptz,
  verification_note       text,
  provider_data           jsonb not null default '{}'::jsonb,  -- sanitized gateway response (never card data)
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  paid_at                 timestamptz
);
create unique index payments_provider_txn_uniq on public.payments(provider, provider_payment_id) where provider_payment_id is not null;
create index payments_order_idx on public.payments(order_id);
create index payments_status_idx on public.payments(status, created_at desc);
create trigger trg_payments_updated before update on public.payments
  for each row execute function public.rb_touch_updated_at();

-- Raw provider notifications, deduplicated by (provider, event_id).
create table public.payment_events (
  id               bigint generated always as identity primary key,
  provider         text not null,
  event_id         text not null,
  payment_id       uuid references public.payments(id) on delete set null,
  event_type       text,
  signature_valid  boolean not null,
  payload          jsonb not null,
  processed_at     timestamptz,
  processing_error text,
  received_at      timestamptz not null default now(),
  unique (provider, event_id)
);

create table public.refunds (
  id                   uuid primary key default gen_random_uuid(),
  order_id             uuid not null references public.orders(id) on delete cascade,
  payment_id           uuid references public.payments(id) on delete set null,
  return_id            uuid,
  amount_cents         int not null check (amount_cents > 0),
  currency             char(3) not null,
  reason               text not null,
  method               text not null,                   -- 'provider' (card gateway) | 'manual' (bank/transfer)
  status               text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  provider_refund_id   text,
  external_reference   text,
  credit_note_number   text unique,
  created_by           uuid references auth.users(id) on delete set null,
  created_by_label     text,
  created_at           timestamptz not null default now(),
  completed_at         timestamptz
);
create index refunds_order_idx on public.refunds(order_id);

-- ---------------------------------------------------------------------------
-- Shipments
-- ---------------------------------------------------------------------------
create table public.shipments (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders(id) on delete cascade,
  carrier            text not null,
  service            text,
  tracking_number    text,
  tracking_url       text,
  status             public.shipment_status not null default 'pending',
  label_path         text,
  weight_grams       int,
  length_cm          numeric(6,1),
  width_cm           numeric(6,1),
  height_cm          numeric(6,1),
  incoterm           public.incoterm not null default 'DAP',
  customs_data       jsonb not null default '{}'::jsonb,
  shipped_at         timestamptz,
  delivered_at       timestamptz,
  created_by         uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index shipments_order_idx on public.shipments(order_id);
create index shipments_tracking_idx on public.shipments(tracking_number);
create trigger trg_shipments_updated before update on public.shipments
  for each row execute function public.rb_touch_updated_at();

create table public.shipment_events (
  id           bigint generated always as identity primary key,
  shipment_id  uuid not null references public.shipments(id) on delete cascade,
  status       public.shipment_status not null,
  description  text,
  location     text,
  occurred_at  timestamptz not null default now(),
  source       text not null default 'manual'
);

-- ---------------------------------------------------------------------------
-- Returns
-- ---------------------------------------------------------------------------
create table public.return_requests (
  id                  uuid primary key default gen_random_uuid(),
  return_number       text not null unique,
  order_id            uuid not null references public.orders(id) on delete cascade,
  customer_id         uuid references public.customers(id) on delete set null,
  email               citext not null,
  status              public.return_status not null default 'requested',
  reason              text not null,
  explanation         text,
  photo_paths         text[] not null default '{}',
  admin_instructions  text,              -- shown to the customer once approved
  rejection_reason    text,
  internal_note       text,
  return_tracking     text,
  refund_amount_cents int,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  decided_at          timestamptz,
  decided_by          uuid references auth.users(id) on delete set null
);
create index return_requests_order_idx on public.return_requests(order_id);
create index return_requests_status_idx on public.return_requests(status, created_at desc);
create trigger trg_return_requests_updated before update on public.return_requests
  for each row execute function public.rb_touch_updated_at();

alter table public.refunds add constraint refunds_return_fk foreign key (return_id) references public.return_requests(id) on delete set null;

create table public.return_items (
  id             uuid primary key default gen_random_uuid(),
  return_id      uuid not null references public.return_requests(id) on delete cascade,
  order_item_id  uuid not null references public.order_items(id) on delete cascade,
  quantity       int not null check (quantity > 0),
  condition      text check (condition in ('as_new', 'minor_defect', 'damaged', 'not_received')),
  restock        boolean,
  restocked_at   timestamptz,
  unique (return_id, order_item_id)
);
