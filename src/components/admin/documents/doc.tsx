import "server-only";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { countryName } from "@/lib/admin/b-format";
import type { Address } from "@/lib/types";

/* Building blocks for printable documents. Missing company details are shown
   as a red "[not set]" marker on screen and left blank when printed — the
   system never invents legal details. */

export interface LegalSettings {
  company_name?: string; registration_number?: string; fiscal_number?: string; vat_number?: string;
  address_line1?: string; address_line2?: string; city?: string; postal_code?: string; country?: string;
  bank_details?: string; eori_number?: string;
}

export function NotSet({ label }: { label: string }) {
  return <span className="not-set text-danger">[{label} not set]</span>;
}

export function Val({ v, label }: { v: string | null | undefined; label: string }) {
  return v && v.trim() ? <>{v}</> : <NotSet label={label} />;
}

export async function loadDocumentData(orderId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) notFound();
  const db = await createClient();
  const [{ data: order }, { data: items }, { data: settings }, { data: shipments }] = await Promise.all([
    db.from("orders").select("*").eq("id", orderId).maybeSingle(),
    db.from("order_items").select("*").eq("order_id", orderId).order("created_at"),
    db.from("store_settings").select("key, value").in("key", ["legal", "store"]),
    db.from("shipments").select("*").eq("order_id", orderId).order("created_at", { ascending: false }).limit(1),
  ]);
  if (!order) notFound();
  const legal = (settings?.find((s) => s.key === "legal")?.value ?? {}) as LegalSettings;
  const store = (settings?.find((s) => s.key === "store")?.value ?? {}) as { name?: string; support_email?: string; phone?: string };
  return { order, items: items ?? [], legal, store, shipment: shipments?.[0] ?? null };
}

export function SellerBlock({ legal, store, showVat = true, showEori = false }: { legal: LegalSettings; store: { support_email?: string; phone?: string }; showVat?: boolean; showEori?: boolean }) {
  return (
    <div className="text-[12px] leading-relaxed">
      <div className="font-medium"><Val v={legal.company_name} label="Company legal name" /></div>
      <div><Val v={legal.address_line1} label="Address" />{legal.address_line2 ? `, ${legal.address_line2}` : ""}</div>
      <div>{[legal.postal_code, legal.city].filter(Boolean).join(" ") || <NotSet label="City" />}, {countryName(legal.country || "XK")}</div>
      <div>Business reg. no.: <Val v={legal.registration_number} label="Registration number" /></div>
      <div>Fiscal no.: <Val v={legal.fiscal_number} label="Fiscal number" /></div>
      {showVat && legal.vat_number && <div>VAT no.: {legal.vat_number}</div>}
      {showEori && <div>EORI / exporter no.: <Val v={legal.eori_number} label="Exporter number" /></div>}
      {store.support_email && <div>{store.support_email}</div>}
      {store.phone && <div>{store.phone}</div>}
    </div>
  );
}

export function AddressLines({ a, title }: { a: Address | null; title: string }) {
  return (
    <div className="text-[12px] leading-relaxed">
      <div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-stone">{title}</div>
      {a ? (
        <>
          <div className="font-medium">{a.full_name}</div>
          <div>{a.line1}{a.line2 ? `, ${a.line2}` : ""}</div>
          <div>{[a.postal_code, a.city].filter(Boolean).join(" ")}{a.region ? `, ${a.region}` : ""}</div>
          <div>{countryName(a.country)}</div>
          {a.phone && <div>{a.phone}</div>}
        </>
      ) : "—"}
    </div>
  );
}

export function DocHeader({ title, meta }: { title: string; meta: ReactNode }) {
  return (
    <header className="mb-10 flex items-start justify-between border-b border-ink pb-6">
      <div>
        <div className="font-serif text-3xl tracking-[0.32em]">RONA BYTYQI</div>
        <div className="mt-1 text-[10px] uppercase tracking-[0.3em] text-gold-deep">Kosovo</div>
      </div>
      <div className="text-right">
        <h1 className="font-serif text-2xl uppercase tracking-[0.12em]">{title}</h1>
        <div className="mt-2 text-[12px] leading-relaxed">{meta}</div>
      </div>
    </header>
  );
}

export const docTable = {
  table: "w-full border-collapse text-[12px]",
  th: "border-b border-ink py-2 pr-2 text-left text-[10px] font-medium uppercase tracking-[0.14em]",
  td: "border-b border-line py-2 pr-2 align-top",
};
