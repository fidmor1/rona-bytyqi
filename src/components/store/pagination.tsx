"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import clsx from "clsx";

export function Pagination({ total, pageSize, page }: { total: number; pageSize: number; page: number }) {
  const path = usePathname();
  const sp = useSearchParams();
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  const link = (n: number) => {
    const p = new URLSearchParams(sp.toString());
    if (n === 1) p.delete("page"); else p.set("page", String(n));
    return `${path}${p.toString() ? `?${p}` : ""}`;
  };
  return (
    <nav className="mt-16 flex justify-center gap-2" aria-label="Pagination">
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <Link key={n} href={link(n)} aria-current={n === page ? "page" : undefined}
          className={clsx("grid h-10 w-10 place-items-center text-sm", n === page ? "bg-ink text-ivory" : "border border-line hover:border-ink")}>{n}</Link>
      ))}
    </nav>
  );
}
