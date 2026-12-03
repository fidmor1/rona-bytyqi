import Link from "next/link";
import clsx from "clsx";

export function CustomerTabs({ active }: { active: "customers" | "newsletter" | "messages" }) {
  const tabs = [
    { id: "customers", href: "/admin/customers", label: "Customers" },
    { id: "newsletter", href: "/admin/customers/newsletter", label: "Newsletter" },
    { id: "messages", href: "/admin/customers/messages", label: "Contact messages" },
  ];
  return (
    <nav className="mb-6 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} className={clsx("-mb-px border-b-2 px-4 py-2 text-sm", active === t.id ? "border-ink text-ink" : "border-transparent text-stone hover:text-ink")}>{t.label}</Link>
      ))}
    </nav>
  );
}
