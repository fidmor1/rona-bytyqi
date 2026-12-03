import { requireAdmin } from "@/lib/auth/admin";
import { AdminSidebar } from "@/components/admin/sidebar";
import { navFor } from "@/components/admin/nav";
import { humanize } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  return (
    <div className="min-h-screen lg:flex">
      <AdminSidebar
        items={navFor(session.role).map((n) => ({ href: n.href, label: n.label }))}
        user={{ name: session.fullName || session.email, role: humanize(session.role) }}
      />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
