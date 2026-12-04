-- =============================================================================
-- RONA BYTYQI — 0008 Explicit table privileges.
--
-- Older Supabase projects (and the local CLI stack) give anon, authenticated
-- and service_role full table privileges in "public" by default; newer hosted
-- projects do not. This migration states the privileges explicitly so both
-- behave the same, then re-applies the narrower rules from 0005.
-- Row-level security (0005) still decides which ROWS each role may touch.
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- The server (service role) works with every table and sequence.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Visitors and signed-in users: plain data privileges, filtered by RLS.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;

-- Re-apply the narrower table rules from 0005 (unchanged, same order).
revoke all on all sequences in schema public from anon, authenticated;
revoke insert, update, delete on public.inventory_levels, public.inventory_movements, public.stock_reservations from anon, authenticated;
revoke insert, delete on public.production_weeks from anon, authenticated;
revoke update on public.production_weeks from anon, authenticated;
grant update (capacity_units, note) on public.production_weeks to authenticated;
revoke insert, delete, update on public.production_jobs from anon, authenticated;
grant update (assigned_to, production_notes) on public.production_jobs to authenticated;
revoke insert, delete on public.customers from anon, authenticated;
revoke update on public.customers from anon, authenticated;
grant update (full_name, phone, locale, marketing_opt_in, notes) on public.customers to authenticated;
revoke insert, update, delete on public.orders from anon, authenticated;
revoke insert, update, delete on public.order_items from anon, authenticated;
revoke update, delete on public.order_events from anon, authenticated;
revoke insert, delete on public.payment_methods from anon, authenticated;
revoke insert, update, delete on public.payments from anon, authenticated;
revoke insert, update, delete on public.payment_events from anon, authenticated;
revoke insert, update, delete on public.refunds from anon, authenticated;
revoke insert, delete on public.return_requests from anon, authenticated;
revoke insert, delete on public.return_items from anon, authenticated;
revoke insert on public.reviews from anon, authenticated;
revoke insert, update, delete on public.newsletter_subscribers from anon, authenticated;
revoke insert, update, delete on public.abandoned_carts from anon, authenticated;
revoke insert, delete on public.contact_messages from anon, authenticated;
revoke insert, delete on public.email_templates from anon, authenticated;
revoke insert, update, delete on public.email_outbox from anon, authenticated;
revoke insert, update, delete on public.audit_logs from anon, authenticated;
revoke insert, update, delete on public.error_logs from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;
