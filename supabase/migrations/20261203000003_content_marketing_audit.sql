-- =============================================================================
-- RONA BYTYQI — 0003 Website content, communication, marketing, audit, limits.
-- =============================================================================

-- Editable homepage / site blocks. key examples: 'home.hero', 'home.sections',
-- 'home.featured_products', 'home.instagram', 'site.announcement'.
create table public.content_blocks (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);
create trigger trg_content_blocks_updated before update on public.content_blocks
  for each row execute function public.rb_touch_updated_at();

create table public.banners (
  id          uuid primary key default gen_random_uuid(),
  placement   text not null check (placement in ('announcement', 'home_promo', 'home_secondary', 'shop_top')),
  title       jsonb not null default '{}'::jsonb,
  body        jsonb not null default '{}'::jsonb,
  cta_label   jsonb not null default '{}'::jsonb,
  link_url    text,
  image_path  text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_banners_updated before update on public.banners
  for each row execute function public.rb_touch_updated_at();

-- Legal & information pages, edited in Admin > Website Content.
create table public.pages (
  slug          text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         jsonb not null,
  body          jsonb not null default '{}'::jsonb,   -- markdown per locale
  is_published  boolean not null default false,
  needs_legal_review boolean not null default true,
  seo_description jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users(id) on delete set null
);
create trigger trg_pages_updated before update on public.pages
  for each row execute function public.rb_touch_updated_at();

create table public.faqs (
  id          uuid primary key default gen_random_uuid(),
  question    jsonb not null,
  answer      jsonb not null,
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.reviews (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references public.products(id) on delete cascade,
  order_item_id      uuid references public.order_items(id) on delete set null,
  customer_id        uuid references public.customers(id) on delete set null,
  author_name        text not null,
  country            char(2),
  rating             int not null check (rating between 1 and 5),
  title              text,
  body               text not null,
  verified_purchase  boolean not null default false,
  status             text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  is_featured        boolean not null default false,    -- shown on the homepage
  created_at         timestamptz not null default now()
);
create index reviews_product_idx on public.reviews(product_id) where status = 'approved';

create table public.newsletter_subscribers (
  id              uuid primary key default gen_random_uuid(),
  email           citext not null unique,
  locale          text not null default 'en',
  status          text not null default 'pending' check (status in ('pending', 'subscribed', 'unsubscribed')),
  source          text,
  confirm_token   text unique,
  consent_at      timestamptz,
  confirmed_at    timestamptz,
  unsubscribed_at timestamptz,
  synced_at       timestamptz,       -- last sync to the external e-mail marketing service
  created_at      timestamptz not null default now()
);

-- Checkouts where the customer entered an e-mail (and consented) but did not pay.
create table public.abandoned_carts (
  id                 uuid primary key default gen_random_uuid(),
  email              citext not null,
  locale             text not null default 'en',
  currency           char(3) not null default 'EUR',
  items              jsonb not null,
  subtotal_eur_cents int not null default 0,
  recovery_token     text not null unique,
  reminder_sent_at   timestamptz,
  recovered_order_id uuid references public.orders(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index abandoned_carts_email_idx on public.abandoned_carts(email);
create trigger trg_abandoned_carts_updated before update on public.abandoned_carts
  for each row execute function public.rb_touch_updated_at();

-- Editable transactional e-mail templates. Body is markdown with {{variables}}.
create table public.email_templates (
  key         text primary key,
  name        text not null,
  subject     jsonb not null,
  body        jsonb not null,
  is_enabled  boolean not null default true,
  variables   text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);
create trigger trg_email_templates_updated before update on public.email_templates
  for each row execute function public.rb_touch_updated_at();

-- Outbox: e-mails are queued in the same transaction as the business event and
-- sent by a worker with retries (so a mail-provider outage never loses a mail).
create table public.email_outbox (
  id             uuid primary key default gen_random_uuid(),
  to_email       citext not null,
  template_key   text not null,
  locale         text not null default 'en',
  variables      jsonb not null default '{}'::jsonb,
  order_id       uuid references public.orders(id) on delete set null,
  dedupe_key     text unique,              -- prevents duplicate notifications for the same event
  status         text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts       int not null default 0,
  last_error     text,
  provider_id    text,
  send_after     timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  sent_at        timestamptz
);
create index email_outbox_pending_idx on public.email_outbox(send_after) where status in ('queued', 'failed');

create table public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       citext not null,
  phone       text,
  subject     text,
  message     text not null,
  order_number text,
  status      text not null default 'new' check (status in ('new', 'answered', 'archived')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Audit log (written by triggers and by the application)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  actor_label  text,
  action       text not null,      -- 'insert' | 'update' | 'delete' | custom e.g. 'payment.verify'
  entity       text not null,
  entity_id    text,
  before       jsonb,
  after        jsonb,
  ip           text,
  created_at   timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity, entity_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs(created_at desc);

create or replace function public.rb_audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id text;
  v_label text;
begin
  if tg_op = 'DELETE' then v_id := (to_jsonb(old)->>tg_argv[0]); else v_id := (to_jsonb(new)->>tg_argv[0]); end if;
  select email::text into v_label from public.admin_users where user_id = auth.uid();
  insert into public.audit_logs(actor_id, actor_label, action, entity, entity_id, before, after)
  values (
    auth.uid(), coalesce(v_label, case when auth.uid() is null then 'system' else 'user' end),
    lower(tg_op), tg_table_name, v_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

-- Audit the configuration and catalog tables (operational tables keep their own ledgers).
do $$
declare
  t record;
begin
  for t in select * from (values
    ('products', 'id'), ('product_variants', 'id'), ('product_prices', 'product_id'), ('categories', 'id'),
    ('collections', 'id'), ('payment_methods', 'code'), ('store_settings', 'key'), ('exchange_rates', 'currency'),
    ('shipping_zones', 'id'), ('shipping_methods', 'id'), ('tax_rules', 'id'), ('tax_country_rates', 'country'),
    ('discount_codes', 'id'), ('admin_users', 'user_id'), ('pages', 'slug'), ('email_templates', 'key'),
    ('content_blocks', 'key'), ('banners', 'id'), ('production_weeks', 'week_start'), ('refunds', 'id'),
    ('return_requests', 'id')
  ) as x(tbl, pk)
  loop
    execute format(
      'create trigger trg_audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.rb_audit_trigger(%2$L)',
      t.tbl, t.pk);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Rate limiting shared across serverless instances (fixed window).
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key           text primary key,
  window_start  timestamptz not null,
  hits          int not null
);

create or replace function public.rb_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_hits int;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update
    set hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

-- Application error log (server-side failures surfaced in Admin > Settings > System health).
create table public.error_logs (
  id          bigint generated always as identity primary key,
  source      text not null,
  message     text not null,
  context     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index error_logs_created_idx on public.error_logs(created_at desc);
