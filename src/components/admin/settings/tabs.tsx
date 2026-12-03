import Link from "next/link";
import clsx from "clsx";

const TABS = [
  { href: "/admin/settings", label: "Store & legal", key: "general" },
  { href: "/admin/settings/currencies", label: "Currencies", key: "currencies" },
  { href: "/admin/settings/tax", label: "Tax & duties", key: "tax" },
  { href: "/admin/settings/users", label: "Team", key: "users" },
  { href: "/admin/settings/system", label: "System", key: "system" },
  { href: "/admin/payments/methods", label: "Payment methods ↗", key: "payments" },
  { href: "/admin/shipping", label: "Shipping ↗", key: "shipping" },
] as const;

export function SettingsTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="mb-8 flex flex-wrap gap-x-6 gap-y-2 border-b border-line text-sm" aria-label="Settings sections">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={clsx("-mb-px border-b-2 pb-3", active === t.key ? "border-ink text-ink" : "border-transparent text-stone hover:text-ink")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
