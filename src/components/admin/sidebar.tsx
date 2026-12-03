"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";

export function AdminSidebar({ items, user }: { items: { href: string; label: string }[]; user: { name: string; role: string } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <>
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-ivory px-4 lg:hidden">
        <Link href="/admin" className="font-serif text-lg tracking-[0.3em]">RONA BYTYQI</Link>
        <button onClick={() => setOpen(!open)} className="text-xs uppercase tracking-[0.16em]" aria-expanded={open}>{open ? "Close" : "Menu"}</button>
      </div>
      <aside className={clsx(
        "fixed inset-y-0 left-0 z-40 w-64 flex-col border-r border-line bg-ivory lg:sticky lg:top-0 lg:flex lg:h-screen",
        open ? "flex" : "hidden",
      )}>
        <div className="px-6 pb-6 pt-8">
          <Link href="/admin" className="font-serif text-xl tracking-[0.3em]">RONA BYTYQI</Link>
          <div className="mt-1 text-[10px] uppercase tracking-[0.3em] text-gold">Atelier admin</div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3">
          {items.map((i) => (
            <Link key={i.href} href={i.href} onClick={() => setOpen(false)}
              className={clsx("mb-0.5 block rounded-sm px-3 py-2 text-sm transition-colors", active(i.href) ? "bg-ink text-ivory" : "text-charcoal hover:bg-champagne/60")}>
              {i.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-line px-6 py-5 text-sm">
          <div className="truncate font-medium">{user.name}</div>
          <div className="text-xs text-stone">{user.role}</div>
          <div className="mt-3 flex gap-4 text-xs uppercase tracking-[0.12em]">
            <a href="/" target="_blank" className="text-stone hover:text-ink">View shop ↗</a>
            <form action="/admin/auth/signout" method="post"><button className="text-stone hover:text-ink">Sign out</button></form>
          </div>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-ink/30 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
