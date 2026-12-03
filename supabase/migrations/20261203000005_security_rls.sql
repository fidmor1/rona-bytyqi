-- =============================================================================
-- RONA BYTYQI — 0005 Security: row-level security, grants, storage buckets.
--
-- Model:
--  * anon / customers read only the published catalogue and public content,
--    and (signed-in) their own customer data, orders, returns and wishlist.
--  * admins read through RLS according to their role.
--  * Every money/stock-changing operation runs through the security-definer
--    functions in 0004, executable ONLY by the service role, which the server
--    calls after checking the administrator's role.
-- =============================================================================

-- Enable RLS on every table in public.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Function execution: lock everything down, then open what is safe.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant execute on function public.rb_product_availability(uuid) to anon, authenticated;
grant execute on function public.rb_catalog_availability(uuid[]) to anon, authenticated;
-- RLS helper functions are evaluated for every visitor (they return false / null for anon).
grant execute on function public.rb_has_role(public.admin_role[]) to anon, authenticated;
grant execute on function public.rb_is_admin() to anon, authenticated;
grant execute on function public.rb_current_admin_role() to anon, authenticated;
grant execute on function public.rb_current_customer_id() to anon, authenticated;
grant execute on function public.rb_dashboard_metrics(timestamptz, timestamptz) to authenticated;
-- helpers used inside RLS expressions / generated columns
grant execute on function public.rb_is_i18n(jsonb) to anon, authenticated;
grant execute on function public.rb_effective_price_eur(public.products, public.product_variants) to anon, authenticated;

-- Sequences are used only inside security-definer functions.
revoke all on all sequences in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Catalogue (public read of published / active rows; product managers write)
-- ---------------------------------------------------------------------------
create policy categories_public_read on public.categories for select using (is_active or public.rb_is_admin());
create policy categories_admin_write on public.categories for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy collections_public_read on public.collections for select using (is_active or public.rb_is_admin());
create policy collections_admin_write on public.collections for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy size_guides_public_read on public.size_guides for select using (true);
create policy size_guides_admin_write on public.size_guides for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy products_public_read on public.products for select using (status = 'published' or public.rb_is_admin());
create policy products_admin_write on public.products for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy product_collections_read on public.product_collections for select using (
  public.rb_is_admin() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_collections_write on public.product_collections for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy product_prices_read on public.product_prices for select using (
  public.rb_is_admin() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_prices_write on public.product_prices for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy product_images_read on public.product_images for select using (
  public.rb_is_admin() or exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_images_write on public.product_images for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

create policy product_variants_read on public.product_variants for select using (
  public.rb_is_admin() or (is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'published')));
create policy product_variants_write on public.product_variants for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));

-- ---------------------------------------------------------------------------
-- Inventory & production (read by staff; changed only through functions,
-- except bin location / thresholds which product managers may edit)
-- ---------------------------------------------------------------------------
create policy inventory_locations_read on public.inventory_locations for select using (public.rb_is_admin());
create policy inventory_locations_write on public.inventory_locations for all
  using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));
create policy inventory_levels_read on public.inventory_levels for select using (public.rb_is_admin());
create policy inventory_movements_read on public.inventory_movements for select using (public.rb_is_admin());
revoke insert, update, delete on public.inventory_levels, public.inventory_movements, public.stock_reservations from anon, authenticated;

create policy production_weeks_read on public.production_weeks for select using (public.rb_is_admin());
create policy production_weeks_write on public.production_weeks for update
  using (public.rb_has_role('{production_manager}')) with check (public.rb_has_role('{production_manager}'));
revoke insert, delete on public.production_weeks from anon, authenticated;
revoke update on public.production_weeks from anon, authenticated;
grant update (capacity_units, note) on public.production_weeks to authenticated;

create policy production_jobs_read on public.production_jobs for select
  using (public.rb_has_role('{production_manager,order_manager}'));
create policy production_jobs_update on public.production_jobs for update
  using (public.rb_has_role('{production_manager}')) with check (public.rb_has_role('{production_manager}'));
revoke insert, delete, update on public.production_jobs from anon, authenticated;
grant update (assigned_to, production_notes) on public.production_jobs to authenticated;
create policy production_job_events_read on public.production_job_events for select
  using (public.rb_has_role('{production_manager,order_manager}'));

create policy non_working_days_read on public.non_working_days for select using (true);
create policy non_working_days_write on public.non_working_days for all
  using (public.rb_has_role('{production_manager}')) with check (public.rb_has_role('{production_manager}'));

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create policy store_settings_public_read on public.store_settings for select
  using (key in ('store', 'currencies', 'fulfilment', 'checkout', 'analytics', 'returns', 'legal', 'social') or public.rb_is_admin());
create policy store_settings_admin_write on public.store_settings for all
  using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));

create policy exchange_rates_public_read on public.exchange_rates for select using (true);
create policy exchange_rates_admin_write on public.exchange_rates for all
  using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));

create policy admin_users_self_read on public.admin_users for select
  using (user_id = auth.uid() or public.rb_has_role('{}'));
create policy admin_users_super_write on public.admin_users for all
  using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));

-- ---------------------------------------------------------------------------
-- Customers (self-service) & staff access
-- ---------------------------------------------------------------------------
create policy customers_self_read on public.customers for select
  using (user_id = auth.uid() or public.rb_has_role('{order_manager}'));
create policy customers_self_update on public.customers for update
  using (user_id = auth.uid() or public.rb_has_role('{order_manager}'))
  with check (user_id = auth.uid() or public.rb_has_role('{order_manager}'));
revoke insert, delete on public.customers from anon, authenticated;
revoke update on public.customers from anon, authenticated;
grant update (full_name, phone, locale, marketing_opt_in, notes) on public.customers to authenticated;

create policy addresses_self on public.addresses for all
  using (customer_id = public.rb_current_customer_id() or public.rb_has_role('{order_manager}'))
  with check (customer_id = public.rb_current_customer_id() or public.rb_has_role('{order_manager}'));

create policy wishlist_self on public.wishlist_items for all
  using (customer_id = public.rb_current_customer_id())
  with check (customer_id = public.rb_current_customer_id());

-- ---------------------------------------------------------------------------
-- Orders, payments, shipments, returns
-- ---------------------------------------------------------------------------
create policy orders_read on public.orders for select using (
  (customer_id is not null and customer_id = public.rb_current_customer_id())
  or public.rb_has_role('{order_manager,production_manager}'));
revoke insert, update, delete on public.orders from anon, authenticated;

create policy order_items_read on public.order_items for select using (
  public.rb_has_role('{order_manager,production_manager}')
  or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = public.rb_current_customer_id()));
revoke insert, update, delete on public.order_items from anon, authenticated;

create policy order_events_read on public.order_events for select using (
  public.rb_has_role('{order_manager,production_manager}')
  or (is_customer_visible and exists (select 1 from public.orders o where o.id = order_id and o.customer_id = public.rb_current_customer_id())));
create policy order_events_staff_note on public.order_events for insert with check (
  type = 'note' and not is_customer_visible and actor_id = auth.uid()
  and public.rb_has_role('{order_manager,production_manager}'));
revoke update, delete on public.order_events from anon, authenticated;

create policy stock_reservations_read on public.stock_reservations for select using (public.rb_is_admin());

create policy payment_methods_admin_read on public.payment_methods for select using (public.rb_has_role('{order_manager}'));
create policy payment_methods_super_write on public.payment_methods for update
  using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));
revoke insert, delete on public.payment_methods from anon, authenticated;

create policy payments_read on public.payments for select using (public.rb_has_role('{order_manager}'));
revoke insert, update, delete on public.payments from anon, authenticated;
create policy payment_events_read on public.payment_events for select using (public.rb_has_role('{}'));
revoke insert, update, delete on public.payment_events from anon, authenticated;
create policy refunds_read on public.refunds for select using (public.rb_has_role('{order_manager}'));
revoke insert, update, delete on public.refunds from anon, authenticated;

create policy discount_codes_admin on public.discount_codes for all
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
create policy discount_redemptions_read on public.discount_redemptions for select using (public.rb_has_role('{order_manager}'));

create policy shipping_zones_read on public.shipping_zones for select using (is_active or public.rb_is_admin());
create policy shipping_zones_write on public.shipping_zones for all
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
create policy shipping_methods_read on public.shipping_methods for select using (is_active or public.rb_is_admin());
create policy shipping_methods_write on public.shipping_methods for all
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));

create policy tax_rules_read on public.tax_rules for select using (public.rb_is_admin());
create policy tax_rules_write on public.tax_rules for all using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));
create policy tax_country_rates_read on public.tax_country_rates for select using (public.rb_is_admin());
create policy tax_country_rates_write on public.tax_country_rates for all using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));

create policy shipments_read on public.shipments for select using (
  public.rb_has_role('{order_manager,production_manager}')
  or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = public.rb_current_customer_id()));
create policy shipments_write on public.shipments for all
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
create policy shipment_events_read on public.shipment_events for select using (
  public.rb_has_role('{order_manager}')
  or exists (select 1 from public.shipments s join public.orders o on o.id = s.order_id
             where s.id = shipment_id and o.customer_id = public.rb_current_customer_id()));
create policy shipment_events_write on public.shipment_events for all
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));

create policy returns_read on public.return_requests for select using (
  public.rb_has_role('{order_manager}') or (customer_id is not null and customer_id = public.rb_current_customer_id()));
create policy returns_staff_update on public.return_requests for update
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
revoke insert, delete on public.return_requests from anon, authenticated;
create policy return_items_read on public.return_items for select using (
  public.rb_has_role('{order_manager}')
  or exists (select 1 from public.return_requests r where r.id = return_id and r.customer_id = public.rb_current_customer_id()));
create policy return_items_staff_update on public.return_items for update
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
revoke insert, delete on public.return_items from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Content & marketing
-- ---------------------------------------------------------------------------
create policy content_blocks_read on public.content_blocks for select using (true);
create policy content_blocks_write on public.content_blocks for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));
create policy banners_read on public.banners for select using (
  public.rb_is_admin() or (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())));
create policy banners_write on public.banners for all
  using (public.rb_has_role('{product_manager}')) with check (public.rb_has_role('{product_manager}'));
create policy pages_read on public.pages for select using (is_published or public.rb_is_admin());
create policy pages_write on public.pages for all using (public.rb_has_role('{}')) with check (public.rb_has_role('{}'));
create policy faqs_read on public.faqs for select using (is_active or public.rb_is_admin());
create policy faqs_write on public.faqs for all
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));

create policy reviews_read on public.reviews for select using (status = 'approved' or public.rb_is_admin());
create policy reviews_moderate on public.reviews for update
  using (public.rb_has_role('{product_manager,order_manager}')) with check (public.rb_has_role('{product_manager,order_manager}'));
create policy reviews_delete on public.reviews for delete using (public.rb_has_role('{}'));
revoke insert on public.reviews from anon, authenticated;

create policy newsletter_admin on public.newsletter_subscribers for select using (public.rb_has_role('{order_manager}'));
revoke insert, update, delete on public.newsletter_subscribers from anon, authenticated;
create policy abandoned_admin on public.abandoned_carts for select using (public.rb_has_role('{order_manager}'));
revoke insert, update, delete on public.abandoned_carts from anon, authenticated;
create policy contact_admin on public.contact_messages for select using (public.rb_has_role('{order_manager}'));
create policy contact_admin_update on public.contact_messages for update
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
revoke insert, delete on public.contact_messages from anon, authenticated;

create policy email_templates_read on public.email_templates for select using (public.rb_has_role('{order_manager}'));
create policy email_templates_write on public.email_templates for update
  using (public.rb_has_role('{order_manager}')) with check (public.rb_has_role('{order_manager}'));
revoke insert, delete on public.email_templates from anon, authenticated;
create policy email_outbox_read on public.email_outbox for select using (public.rb_has_role('{order_manager}'));
revoke insert, update, delete on public.email_outbox from anon, authenticated;

create policy audit_logs_read on public.audit_logs for select using (public.rb_has_role('{}'));
revoke insert, update, delete on public.audit_logs from anon, authenticated;
create policy error_logs_read on public.error_logs for select using (public.rb_has_role('{}'));
revoke insert, update, delete on public.error_logs from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage buckets (uploads go through the server, which checks the admin
-- role, validates and optimises the image and writes with the service role).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('product-images', 'product-images', true, 15728640, array['image/webp', 'image/jpeg', 'image/png', 'image/avif']),
      ('site-content', 'site-content', true, 15728640, array['image/webp', 'image/jpeg', 'image/png', 'image/avif']),
      ('return-photos', 'return-photos', false, 10485760, array['image/webp', 'image/jpeg', 'image/png']),
      ('documents', 'documents', false, 10485760, array['application/pdf', 'image/png'])
    on conflict (id) do nothing;
  end if;
end $$;
