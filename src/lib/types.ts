import type { I18nText } from "@/lib/i18n/config";

/* Row types mirroring supabase/migrations. Keep in sync with the schema. */

export type AdminRole = "super_admin" | "product_manager" | "order_manager" | "production_manager";
export type ProductStatus = "draft" | "published" | "unpublished" | "archived";
export type FulfilmentType = "ready_to_ship" | "made_to_order";
export type OrderStatus =
  | "new" | "awaiting_payment" | "payment_confirmed" | "processing" | "in_production"
  | "quality_control" | "ready_for_dispatch" | "shipped" | "delivered" | "cancelled" | "returned";
export type PaymentStatus = "pending" | "processing" | "paid" | "failed" | "cancelled" | "refunded" | "partially_refunded";
export type ProductionStatus =
  | "awaiting_payment" | "awaiting_production" | "cutting" | "sewing" | "finishing"
  | "quality_control" | "ready_for_dispatch" | "shipped" | "completed" | "cancelled";
export type Incoterm = "DAP" | "DDP";
export type ShipmentStatus = "pending" | "label_created" | "in_transit" | "out_for_delivery" | "delivered" | "exception" | "returned_to_sender";
export type ReturnStatus = "requested" | "approved" | "rejected" | "in_transit" | "received" | "refunded" | "closed";
export type DiscountType = "percent" | "fixed" | "free_shipping";
export type InventoryReason =
  | "initial_stock" | "stock_received" | "manual_adjustment" | "stock_count_correction" | "reservation"
  | "reservation_released" | "sale" | "return_restocked" | "cancellation_restocked" | "damaged" | "damaged_written_off" | "transfer";

export const ORDER_STATUSES: OrderStatus[] = [
  "new", "awaiting_payment", "payment_confirmed", "processing", "in_production",
  "quality_control", "ready_for_dispatch", "shipped", "delivered", "cancelled", "returned",
];
export const PAYMENT_STATUSES: PaymentStatus[] = ["pending", "processing", "paid", "failed", "cancelled", "refunded", "partially_refunded"];
export const PRODUCTION_STATUSES: ProductionStatus[] = [
  "awaiting_payment", "awaiting_production", "cutting", "sewing", "finishing",
  "quality_control", "ready_for_dispatch", "shipped", "completed", "cancelled",
];

export interface Category {
  id: string;
  slug: string;
  parent_id: string | null;
  name: I18nText;
  description: I18nText;
  image_path: string | null;
  sort_order: number;
  is_active: boolean;
  show_in_nav: boolean;
  seo_title: I18nText;
  seo_description: I18nText;
}

export interface Collection {
  id: string;
  slug: string;
  name: I18nText;
  description: I18nText;
  image_path: string | null;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: I18nText;
  description: I18nText;
  category_id: string | null;
  fulfilment_type: FulfilmentType;
  status: ProductStatus;
  price_cents: number;
  sale_price_cents: number | null;
  fabric: I18nText;
  material: I18nText;
  care: I18nText;
  measurements: I18nText;
  size_guide_id: string | null;
  weight_grams: number | null;
  package_length_cm: number | null;
  package_width_cm: number | null;
  package_height_cm: number | null;
  country_of_manufacture: string | null;
  hs_code: string | null;
  customs_description: string | null;
  dispatch_days_min: number | null;
  dispatch_days_max: number | null;
  production_days_min: number | null;
  production_days_max: number | null;
  production_units: number;
  allows_custom_measurements: boolean;
  is_featured: boolean;
  is_bestseller: boolean;
  is_new_arrival: boolean;
  sort_order: number;
  units_sold: number;
  seo_title: I18nText;
  seo_description: I18nText;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  storage_path: string;
  renditions: Record<string, string>;
  alt: I18nText;
  color: string | null;
  width: number | null;
  height: number | null;
  blur_data_url: string | null;
  sort_order: number;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string | null;
  price_override_cents: number | null;
  is_active: boolean;
  sort_order: number;
}

export interface RegionalPrice {
  product_id: string;
  currency: string;
  price_cents: number;
  sale_price_cents: number | null;
}

export interface InventoryLevel {
  variant_id: string;
  location_id: string;
  on_hand: number;
  reserved: number;
  sold: number;
  returned: number;
  damaged: number;
  bin_location: string | null;
  low_stock_threshold: number | null;
}

export interface ShippingZone {
  id: string;
  code: string;
  name: string;
  countries: string[];
  is_rest_of_world: boolean;
  default_incoterm: Incoterm;
  sort_order: number;
  is_active: boolean;
}

export interface WeightTier {
  max_grams: number;
  price_cents: number;
}

export interface ShippingMethod {
  id: string;
  zone_id: string;
  code: string;
  name: I18nText;
  carrier: string;
  price_cents: number | null;
  weight_tiers: WeightTier[];
  free_over_cents: number | null;
  min_delivery_days: number | null;
  max_delivery_days: number | null;
  incoterm: Incoterm | null;
  is_active: boolean;
  sort_order: number;
}

export interface TaxRule {
  id: string;
  code: string;
  name: string;
  scope: "domestic" | "export";
  countries: string[];
  is_fallback: boolean;
  incoterm: Incoterm;
  vat_rate_percent: number | null;
  use_country_vat_rates: boolean;
  prices_include_vat: boolean;
  vat_applies_to_shipping: boolean;
  duty_rate_percent: number | null;
  duty_de_minimis_cents: number | null;
  duty_applies_to_shipping: boolean;
  ioss_enabled: boolean;
  ioss_threshold_cents: number;
  ioss_number: string | null;
  customer_notice: I18nText;
  requires_professional_review: boolean;
  reviewed_at: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface DiscountCode {
  id: string;
  code: string;
  description: string | null;
  type: DiscountType;
  value: number;
  min_subtotal_cents: number;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  uses_count: number;
  once_per_customer: boolean;
  product_ids: string[];
  category_ids: string[];
  is_active: boolean;
}

export interface PaymentMethodRow {
  code: string;
  kind: "card" | "manual_transfer";
  adapter: string;
  display_name: I18nText;
  description: I18nText;
  instructions: I18nText;
  charge_currency: string;
  reservation_minutes: number;
  config: Record<string, unknown>;
  is_enabled: boolean;
  sort_order: number;
}

export interface Address {
  full_name: string;
  phone?: string | null;
  country: string;
  region?: string | null;
  city: string;
  postal_code?: string | null;
  line1: string;
  line2?: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  customer_id: string | null;
  email: string;
  full_name: string;
  phone: string;
  locale: string;
  shipping_address: Address;
  billing_address: Address | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: string;
  currency: string;
  display_currency: string;
  fx_rate: number;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  duties_cents: number;
  total_cents: number;
  total_eur_cents: number;
  refunded_cents: number;
  discount_code: string | null;
  shipping_method_name: string | null;
  shipping_zone_code: string | null;
  incoterm: Incoterm;
  tax_breakdown: Record<string, unknown>;
  has_made_to_order: boolean;
  estimated_dispatch_from: string | null;
  estimated_dispatch_to: string | null;
  reservation_expires_at: string | null;
  requires_attention: boolean;
  attention_reason: string | null;
  customer_note: string | null;
  invoice_number: string | null;
  created_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  sku: string;
  size: string;
  color: string;
  image_path: string | null;
  quantity: number;
  unit_price_cents: number;
  unit_price_eur_cents: number;
  discount_cents: number;
  line_total_cents: number;
  fulfilment_type: FulfilmentType;
  custom_measurements: Record<string, string> | null;
  hs_code: string | null;
  country_of_origin: string | null;
  weight_grams: number | null;
  estimated_dispatch_from: string | null;
  estimated_dispatch_to: string | null;
  returned_quantity: number;
}

export interface Payment {
  id: string;
  order_id: string;
  method_code: string;
  provider: string;
  provider_payment_id: string | null;
  customer_reference: string | null;
  customer_reference_at: string | null;
  amount_cents: number;
  currency: string;
  status: PaymentStatus;
  received_amount_cents: number | null;
  received_currency: string | null;
  refunded_cents: number;
  failure_reason: string | null;
  verified_by_label: string | null;
  verified_at: string | null;
  verification_note: string | null;
  created_at: string;
  paid_at: string | null;
}

/** Availability payload returned by rb_product_availability(). */
export interface ProductAvailability {
  fulfilment_type: FulfilmentType;
  variants: { variant_id: string; size: string; color: string; available: number }[];
  dispatch_from?: string;
  dispatch_to?: string;
  mto_available?: boolean;
  production_days_min?: number | null;
  production_days_max?: number | null;
  production_start?: string;
}
