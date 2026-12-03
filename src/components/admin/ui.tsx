import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { formatMoney } from "@/lib/money";

/* Small admin UI kit. Shared by every admin page — keep it simple and calm. */

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {back && <Link href={back.href} className="mb-2 inline-block text-xs uppercase tracking-[0.16em] text-stone hover:text-ink">← {back.label}</Link>}
        <h1 className="font-serif text-3xl font-light sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-stone">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("rounded-sm border border-line bg-white", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
          <h2 className="text-[12px] font-medium uppercase tracking-[0.16em] text-charcoal">{title}</h2>
          {actions}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: "warn" | "ok" }) {
  const inner = (
    <div className={clsx("h-full rounded-sm border bg-white p-5 transition-colors", tone === "warn" ? "border-gold" : "border-line", href && "hover:border-ink")}>
      <div className="text-[11px] uppercase tracking-[0.16em] text-stone">{label}</div>
      <div className="mt-2 font-serif text-3xl">{value}</div>
      {hint && <div className="mt-1 text-xs text-stone">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

const TONES: Record<string, string> = {
  neutral: "bg-porcelain text-charcoal",
  info: "bg-champagne text-ink",
  ok: "bg-[#e3ebdf] text-success",
  warn: "bg-[#f6e7c8] text-gold-deep",
  danger: "bg-[#f3dcd8] text-danger",
  dark: "bg-ink text-ivory",
};

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  draft: "neutral", published: "ok", unpublished: "warn", archived: "neutral",
  new: "info", awaiting_payment: "warn", payment_confirmed: "ok", processing: "info", in_production: "info",
  quality_control: "info", ready_for_dispatch: "dark", shipped: "ok", delivered: "ok", cancelled: "danger", returned: "neutral",
  pending: "warn", paid: "ok", failed: "danger", refunded: "neutral", partially_refunded: "warn",
  awaiting_production: "warn", cutting: "info", sewing: "info", finishing: "info", completed: "ok",
  requested: "warn", approved: "info", rejected: "danger", in_transit: "info", received: "info", closed: "neutral",
  ready_to_ship: "dark", made_to_order: "info", active: "ok", inactive: "neutral",
};

export function humanize(s: string) {
  return s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function StatusBadge({ status, label, tone }: { status: string; label?: string; tone?: keyof typeof TONES }) {
  return (
    <span className={clsx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium", TONES[tone ?? STATUS_TONE[status] ?? "neutral"])}>
      {label ?? humanize(status)}
    </span>
  );
}

export function Money({ cents, currency = "EUR" }: { cents: number | null | undefined; currency?: string }) {
  if (cents == null) return <span className="text-mist">—</span>;
  return <span className="tabular-nums">{formatMoney(cents, currency)}</span>;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-sm border border-dashed border-line bg-white px-6 py-16 text-center">
      <p className="font-serif text-2xl">{title}</p>
      {children && <div className="mt-2 max-w-md text-sm text-stone">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "danger" | "ok"; children: ReactNode }) {
  const cls = { info: "border-line bg-porcelain", warn: "border-gold bg-[#fbf3e3]", danger: "border-danger/40 bg-[#fbecea]", ok: "border-success/40 bg-[#eef3ec]" }[tone];
  return <div className={clsx("rounded-sm border px-4 py-3 text-sm text-charcoal", cls)}>{children}</div>;
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-stone">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-mist">{hint}</span>}
    </label>
  );
}

/** Tailwind class strings for admin form controls and buttons. */
export const ui = {
  input: "block w-full rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-mist focus:border-ink focus:outline-none",
  select: "block w-full rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none",
  textarea: "block w-full rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-mist focus:border-ink focus:outline-none min-h-24",
  checkbox: "h-4 w-4 accent-[#1b1916]",
  btn: "inline-flex items-center justify-center gap-2 rounded-sm px-4 h-10 text-[12px] font-medium uppercase tracking-[0.12em] transition-colors disabled:opacity-40 disabled:cursor-not-allowed",
  btnPrimary: "inline-flex items-center justify-center gap-2 rounded-sm px-4 h-10 text-[12px] font-medium uppercase tracking-[0.12em] transition-colors disabled:opacity-40 bg-ink text-ivory hover:bg-charcoal",
  btnSecondary: "inline-flex items-center justify-center gap-2 rounded-sm px-4 h-10 text-[12px] font-medium uppercase tracking-[0.12em] transition-colors disabled:opacity-40 border border-line bg-white text-ink hover:border-ink",
  btnDanger: "inline-flex items-center justify-center gap-2 rounded-sm px-4 h-10 text-[12px] font-medium uppercase tracking-[0.12em] transition-colors disabled:opacity-40 border border-danger/40 bg-white text-danger hover:bg-danger hover:text-ivory",
  btnGold: "inline-flex items-center justify-center gap-2 rounded-sm px-5 h-11 text-[12px] font-semibold uppercase tracking-[0.16em] transition-colors bg-gold text-ivory hover:bg-gold-deep",
  table: "w-full text-left text-sm",
  th: "border-b border-line px-3 py-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-stone whitespace-nowrap",
  td: "border-b border-line/70 px-3 py-3 align-middle",
};

export function DataTable({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto rounded-sm border border-line bg-white"><table className={ui.table}>{children}</table></div>;
}
