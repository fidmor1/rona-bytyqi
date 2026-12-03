import Link from "next/link";
import type { ReactNode } from "react";

/** Centred uppercase section title with an optional short lead and "view all" link. */
export function SectionHeading({ eyebrow, title, lead, link }: { eyebrow?: string; title: string; lead?: ReactNode; link?: { href: string; label: string }; center?: boolean }) {
  return (
    <div className="mx-auto mb-8 max-w-2xl text-center sm:mb-10">
      {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
      <h2 className="section-title">{title}</h2>
      {lead && <p className="mx-auto mt-2 max-w-lg text-[14px] text-stone">{lead}</p>}
      {link && <Link href={link.href} className="mt-3 inline-block text-[11.5px] font-medium uppercase tracking-[0.14em] text-charcoal underline underline-offset-4 hover:text-ink">{link.label}</Link>}
    </div>
  );
}
