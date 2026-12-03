import type { AdminRole } from "@/lib/types";
import { canAccess } from "@/lib/auth/access";

export const ADMIN_NAV = [
  { area: "dashboard", href: "/admin", label: "Dashboard" },
  { area: "products", href: "/admin/products", label: "Products" },
  { area: "categories", href: "/admin/categories", label: "Categories" },
  { area: "inventory", href: "/admin/inventory", label: "Inventory" },
  { area: "production", href: "/admin/production", label: "Production" },
  { area: "orders", href: "/admin/orders", label: "Orders" },
  { area: "payments", href: "/admin/payments", label: "Payments" },
  { area: "customers", href: "/admin/customers", label: "Customers" },
  { area: "shipping", href: "/admin/shipping", label: "Shipping" },
  { area: "returns", href: "/admin/returns", label: "Returns" },
  { area: "discounts", href: "/admin/discounts", label: "Discounts" },
  { area: "analytics", href: "/admin/analytics", label: "Analytics" },
  { area: "content", href: "/admin/content", label: "Website Content" },
  { area: "settings", href: "/admin/settings", label: "Settings" },
] as const;

export function navFor(role: AdminRole) {
  return ADMIN_NAV.filter((n) => canAccess(role, n.area));
}
