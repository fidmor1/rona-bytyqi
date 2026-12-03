import Link from "next/link";
import type { ReactNode } from "react";

export function SectionHeading({ eyebrow, title, lead, link, center }: { eyebrow?: string; title: string; lead?: ReactNode; link?: { href: string; label: string }; center?: boolean }) {
  return (
    <div className={center ? "mx-auto mb-12 max-w-2xl text-center" : "mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"}>
      <div>
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h2 className="display text-[40px] sm:text-5xl lg:text-[56px]">{title}</h2>
        {lead && <p className="mt-3 max-w-lg text-[15px] text-stone">{lead}</p>}
      </div>
      {link && <Link href={link.href} className="link-underline self-start whitespace-nowrap text-[11px] uppercase tracking-[0.22em] sm:self-auto">{link.label}</Link>}
    </div>
  );
}
