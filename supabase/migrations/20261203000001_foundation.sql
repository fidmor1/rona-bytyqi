-- =============================================================================
-- RONA BYTYQI — 0001 Foundation: extensions, enums, admin roles, settings,
-- catalog (categories, collections, products, images, variants), inventory.
-- All money is stored as integer minor units (cents). Base currency: EUR.
-- Translatable text is stored as jsonb: {"en": "...", "sq": "..."}.
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.admin_role as enum ('super_admin', 'product_manager', 'order_manager', 'production_manager');
create type public.product_status as enum ('draft', 'published', 'unpublished', 'archived');
create type public.fulfilment_type as enum ('ready_to_ship', 'made_to_order');

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.rb_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Translatable text must be an object of locale -> string.
create or replace function public.rb_is_i18n(v jsonb) returns boolean
language sql immutable as $$
  select v is null or jsonb_typeof(v) = 'object'
$$;

-- ---------------------------------------------------------------------------
-- Admin users & role-based access control
-- ---------------------------------------------------------------------------
create table public.admin_users (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       citext not null unique,
  full_name   text not null default '',
  role        public.admin_role not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_admin_users_updated before update on public.admin_users
  for each row execute function public.rb_touch_updated_at();

-- Returns the active admin role of the current user, or null.
create or replace function public.rb_current_admin_role() returns public.admin_role
language sql stable security definer set search_path = public as $$
  select role from public.admin_users where user_id = auth.uid() and is_active
$$;

-- True when the current user is an active admin holding one of the given roles.
-- super_admin is always allowed.
create or replace function public.rb_has_role(roles public.admin_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid() and is_active
      and (role = 'super_admin' or role = any(roles))
  )
$$;

create or replace function public.rb_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid() and is_active)
$$;

-- ---------------------------------------------------------------------------
-- Store settings (key/value, edited from Admin > Settings)
-- ---------------------------------------------------------------------------
create table public.store_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);
create trigger trg_store_settings_updated before update on public.store_settings
  for each row execute function public.rb_touch_updated_at();

create or replace function public.rb_setting(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select value from public.store_settings where key = p_key
$$;

-- Exchange rates relative to EUR (1 EUR = rate units of currency).
create table public.exchange_rates (
  currency    char(3) primary key check (currency ~ '^[A-Z]{3}$'),
  rate        numeric(18, 8) not null check (rate > 0),
  source      text not null default 'manual',      -- 'ecb' | 'manual'
  is_manual   boolean not null default false,      -- manual rates are never overwritten by the ECB sync
  updated_at  timestamptz not null default now()
);

-- Non-working days (public holidays, studio closures) used for dispatch-date estimates.
create table public.non_working_days (
  day    date primary key,
  label  text not null default ''
);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  parent_id     uuid references public.categories(id) on delete set null,
  name          jsonb not null check (public.rb_is_i18n(name)),
  description   jsonb not null default '{}'::jsonb check (public.rb_is_i18n(description)),
  image_path    text,
  sort_order    int not null default 0,
  is_active     boolean not null default true,
  show_in_nav   boolean not null default false,
  seo_title     jsonb not null default '{}'::jsonb,
  seo_description jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger trg_categories_updated before update on public.categories
  for each row execute function public.rb_touch_updated_at();

create table public.collections (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name          jsonb not null check (public.rb_is_i18n(name)),
  description   jsonb not null default '{}'::jsonb,
  image_path    text,
  is_featured   boolean not null default false,
  is_active     boolean not null default true,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger trg_collections_updated before update on public.collections
  for each row execute function public.rb_touch_updated_at();

create table public.size_guides (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  content     jsonb not null default '{}'::jsonb,   -- {"en": "markdown", "sq": "markdown"}
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_size_guides_updated before update on public.size_guides
  for each row execute function public.rb_touch_updated_at();

create table public.products (
  id                      uuid primary key default gen_random_uuid(),
  slug                    text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sku                     text not null unique check (length(sku) between 2 and 64),
  name                    jsonb not null check (public.rb_is_i18n(name) and coalesce(name->>'en', '') <> ''),
  description             jsonb not null default '{}'::jsonb check (public.rb_is_i18n(description)),
  category_id             uuid references public.categories(id) on delete set null,
  fulfilment_type         public.fulfilment_type not null default 'ready_to_ship',
  status                  public.product_status not null default 'draft',
  -- Prices in EUR cents. sale_price_cents is the discounted price (must be lower).
  price_cents             int not null check (price_cents >= 0),
  sale_price_cents        int check (sale_price_cents is null or sale_price_cents >= 0),
  effective_price_cents   int generated always as (coalesce(sale_price_cents, price_cents)) stored,
  fabric                  jsonb not null default '{}'::jsonb check (public.rb_is_i18n(fabric)),
  material                jsonb not null default '{}'::jsonb check (public.rb_is_i18n(material)),
  care                    jsonb not null default '{}'::jsonb check (public.rb_is_i18n(care)),
  measurements            jsonb not null default '{}'::jsonb check (public.rb_is_i18n(measurements)),
  size_guide_id           uuid references public.size_guides(id) on delete set null,
  -- Logistics & customs
  weight_grams            int check (weight_grams is null or weight_grams > 0),
  package_length_cm       numeric(6,1),
  package_width_cm        numeric(6,1),
  package_height_cm       numeric(6,1),
  country_of_manufacture  char(2) check (country_of_manufacture is null or country_of_manufacture ~ '^[A-Z]{2}$'),
  hs_code                 text check (hs_code is null or hs_code ~ '^[0-9]{6,10}$'),
  customs_description     text,
  -- Ready-to-ship: dispatch window in working days after payment.
  dispatch_days_min       int check (dispatch_days_min is null or dispatch_days_min >= 0),
  dispatch_days_max       int check (dispatch_days_max is null or dispatch_days_max >= 0),
  -- Made-to-order: production window in working days and capacity consumed per piece.
  production_days_min     int check (production_days_min is null or production_days_min >= 0),
  production_days_max     int check (production_days_max is null or production_days_max >= 0),
  production_units        int not null default 1 check (production_units > 0),
  allows_custom_measurements boolean not null default false,
  -- Merchandising
  is_featured             boolean not null default false,
  is_bestseller           boolean not null default false,
  is_new_arrival          boolean not null default false,
  sort_order              int not null default 0,
  units_sold              int not null default 0,
  -- SEO
  seo_title               jsonb not null default '{}'::jsonb,
  seo_description         jsonb not null default '{}'::jsonb,
  published_at            timestamptz,
  created_by              uuid references auth.users(id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  search_vector           tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(name->>'en', '') || ' ' || coalesce(name->>'sq', '') || ' ' || sku), 'A') ||
    setweight(to_tsvector('simple', coalesce(description->>'en', '') || ' ' || coalesce(description->>'sq', '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(fabric->>'en', '') || ' ' || coalesce(material->>'en', '')), 'B')
  ) stored,
  constraint products_sale_lt_price check (sale_price_cents is null or sale_price_cents < price_cents),
  constraint products_dispatch_range check (dispatch_days_min is null or dispatch_days_max is null or dispatch_days_min <= dispatch_days_max),
  constraint products_production_range check (production_days_min is null or production_days_max is null or production_days_min <= production_days_max),
  constraint products_mto_requires_production_time check (
    fulfilment_type <> 'made_to_order' or status <> 'published' or production_days_max is not null
  )
);
create index products_status_idx on public.products(status);
create index products_price_idx on public.products(effective_price_cents) where status = 'published';
create index products_category_idx on public.products(category_id);
create index products_search_idx on public.products using gin(search_vector);
create index products_flags_idx on public.products(is_new_arrival, is_bestseller, is_featured) where status = 'published';
create trigger trg_products_updated before update on public.products
  for each row execute function public.rb_touch_updated_at();

create or replace function public.rb_products_published_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger trg_products_published_at before insert or update of status on public.products
  for each row execute function public.rb_products_published_at();

create table public.product_collections (
  product_id     uuid not null references public.products(id) on delete cascade,
  collection_id  uuid not null references public.collections(id) on delete cascade,
  sort_order     int not null default 0,
  primary key (product_id, collection_id)
);

-- Regional prices: an explicit price in a given currency overrides FX conversion.
create table public.product_prices (
  product_id        uuid not null references public.products(id) on delete cascade,
  currency          char(3) not null check (currency ~ '^[A-Z]{3}$' and currency <> 'EUR'),
  price_cents       int not null check (price_cents >= 0),
  sale_price_cents  int check (sale_price_cents is null or sale_price_cents >= 0),
  updated_at        timestamptz not null default now(),
  primary key (product_id, currency),
  check (sale_price_cents is null or sale_price_cents < price_cents)
);

create table public.product_images (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products(id) on delete cascade,
  storage_path  text not null,                -- path inside the 'product-images' bucket (largest rendition)
  renditions    jsonb not null default '{}'::jsonb, -- {"640": "path", "1280": "path", "2048": "path"}
  alt           jsonb not null default '{}'::jsonb,
  color         text,                         -- optional: image belongs to a colour variant
  width         int,
  height        int,
  blur_data_url text,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now()
);
create index product_images_product_idx on public.product_images(product_id, sort_order);

create table public.product_variants (
  id                    uuid primary key default gen_random_uuid(),
  product_id            uuid not null references public.products(id) on delete cascade,
  sku                   text not null unique check (length(sku) between 2 and 80),
  size                  text not null,
  color                 text not null,
  color_hex             text check (color_hex is null or color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  price_override_cents  int check (price_override_cents is null or price_override_cents >= 0),
  is_active             boolean not null default true,
  sort_order            int not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (product_id, size, color)
);
create index product_variants_product_idx on public.product_variants(product_id);
create trigger trg_product_variants_updated before update on public.product_variants
  for each row execute function public.rb_touch_updated_at();

-- ---------------------------------------------------------------------------
-- Inventory (ready-to-ship physical stock)
-- available = on_hand - reserved. "sold", "returned", "damaged" are counters.
-- ---------------------------------------------------------------------------
create table public.inventory_locations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  country     char(2) not null default 'XK',
  is_default  boolean not null default false,
  created_at  timestamptz not null default now()
);
create unique index inventory_locations_one_default on public.inventory_locations(is_default) where is_default;

create table public.inventory_levels (
  variant_id           uuid not null references public.product_variants(id) on delete cascade,
  location_id          uuid not null references public.inventory_locations(id) on delete restrict,
  on_hand              int not null default 0,
  reserved             int not null default 0,
  sold                 int not null default 0,
  returned             int not null default 0,
  damaged              int not null default 0,
  bin_location         text,                       -- shelf / rail / box in the studio
  low_stock_threshold  int,                        -- null = use store default
  updated_at           timestamptz not null default now(),
  primary key (variant_id, location_id),
  constraint inventory_nonnegative check (on_hand >= 0 and reserved >= 0 and sold >= 0 and returned >= 0 and damaged >= 0),
  constraint inventory_reserved_le_on_hand check (reserved <= on_hand)
);
create trigger trg_inventory_levels_updated before update on public.inventory_levels
  for each row execute function public.rb_touch_updated_at();

create type public.inventory_reason as enum (
  'initial_stock', 'stock_received', 'manual_adjustment', 'stock_count_correction',
  'reservation', 'reservation_released', 'sale', 'return_restocked', 'cancellation_restocked', 'damaged', 'damaged_written_off', 'transfer'
);

-- Append-only inventory ledger: every change is recorded with who, why and how much.
create table public.inventory_movements (
  id               bigint generated always as identity primary key,
  variant_id       uuid not null references public.product_variants(id) on delete cascade,
  location_id      uuid not null references public.inventory_locations(id),
  reason           public.inventory_reason not null,
  on_hand_change   int not null default 0,
  reserved_change  int not null default 0,
  on_hand_after    int not null,
  reserved_after   int not null,
  reference_type   text,          -- 'order' | 'return' | 'adjustment'
  reference_id     uuid,
  note             text,
  actor_id         uuid references auth.users(id) on delete set null,
  actor_label      text,          -- e-mail or 'system' / 'customer'
  created_at       timestamptz not null default now()
);
create index inventory_movements_variant_idx on public.inventory_movements(variant_id, created_at desc);
create index inventory_movements_created_idx on public.inventory_movements(created_at desc);

create or replace function public.rb_inventory_ledger_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'inventory_movements is append-only';
end $$;
create trigger trg_inventory_movements_immutable before update or delete on public.inventory_movements
  for each row execute function public.rb_inventory_ledger_immutable();

-- ---------------------------------------------------------------------------
-- Made-to-order production capacity, per ISO week (Monday start).
-- capacity_units null => use store_settings.production.weekly_capacity_units.
-- ---------------------------------------------------------------------------
create table public.production_weeks (
  week_start      date primary key check (extract(isodow from week_start) = 1),
  capacity_units  int check (capacity_units is null or capacity_units >= 0),
  used_units      int not null default 0 check (used_units >= 0),
  note            text,
  updated_at      timestamptz not null default now()
);
create trigger trg_production_weeks_updated before update on public.production_weeks
  for each row execute function public.rb_touch_updated_at();
