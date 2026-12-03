import { requireAdmin } from "@/lib/auth/admin";
import { PrintButton } from "@/components/admin/documents/print-button";

export const dynamic = "force-dynamic";

export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin("orders");
  return (
    <div className="min-h-screen bg-porcelain py-10 print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 14mm; }
        @media print {
          .no-print { display: none !important; }
          .not-set { color: transparent !important; }
          body { background: #fff !important; }
        }
      `}</style>
      <PrintButton />
      <div className="mx-auto max-w-[820px] bg-white p-10 text-ink shadow-sm print:max-w-none print:p-0 print:shadow-none">{children}</div>
    </div>
  );
}
