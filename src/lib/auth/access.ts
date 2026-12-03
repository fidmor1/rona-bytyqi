import type { AdminRole } from "@/lib/types";

/** Which admin areas each role can use (super_admin can use everything). */
export const ROLE_ACCESS: Record<string, AdminRole[]> = {
  dashboard: ["product_manager", "order_manager", "production_manager"],
  products: ["product_manager"],
  categories: ["product_manager"],
  inventory: ["product_manager", "production_manager"],
  production: ["production_manager"],
  orders: ["order_manager", "production_manager"],
  payments: ["order_manager"],
  customers: ["order_manager"],
  shipping: ["order_manager"],
  returns: ["order_manager"],
  discounts: ["order_manager"],
  analytics: ["order_manager", "product_manager"],
  content: ["product_manager"],
  settings: [],
};

export function canAccess(role: AdminRole, area: keyof typeof ROLE_ACCESS | string): boolean {
  if (role === "super_admin") return true;
  return (ROLE_ACCESS[area] ?? []).includes(role);
}

