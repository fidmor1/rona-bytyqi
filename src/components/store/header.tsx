"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { href, localeNames, locales, type Locale } from "@/lib/i18n/config";
import { savePreferences } from "@/app/[locale]/prefs-actions";
import { useCart, useStore, useWishlist } from "./providers";
import { BagIcon, CloseIcon, HeartIcon, MenuIcon, SearchIcon, UserIcon } from "./icons";

export function useNav() {
  const { dict, locale } = useStore();
  return [
    { href: href("/shop/new-arrivals", locale), label: dict.nav.newArrivals },
    { href: href("/shop", locale), label: dict.nav.shopAll },
    { href: href("/shop/evening-dresses", locale), label: dict.nav.evening },
    { href: href("/shop/luxury-gowns", locale), label: dict.nav.gowns },
    { href: href("/shop/best-sellers", locale), label: dict.nav.bestSellers },
    { href: href("/shop/sale", locale), label: dict.nav.sale },
    { href: href("/contact", locale), label: dict.nav.contact },
  ];
}

export function Header({ announcement }: { announcement?: { text: string; href: string | null } | null }) {
  const { dict, locale } = useStore();
  const cart = useCart();
  const wish = useWishlist();
  const nav = useNav();
  const path = usePathname();
  const isHome = path === `/${locale}`;
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => { setMenu(false); setSearch(false); }, [path]);
  useEffect(() => { document.body.style.overflow = menu ? "hidden" : ""; }, [menu]);

  const transparent = isHome && !scrolled && !menu && !search;

  return (
    <>
      <div className={clsx(isHome ? "fixed inset-x-0 top-0" : "sticky top-0", "z-40")}>
      {announcement?.text && (
        <div className="relative bg-ink px-4 py-2 text-center text-[10.5px] uppercase tracking-[0.22em] text-ivory/90">
          {announcement.href ? <Link href={announcement.href} className="hover:text-champagne">{announcement.text}</Link> : announcement.text}
        </div>
      )}
      <header className={clsx(
        "relative transition-colors duration-500",
        transparent ? "bg-transparent text-ivory" : "bg-ivory/95 text-ink backdrop-blur-md border-b border-line/70",
      )}>
        <div className="container-luxe">
          <div className="grid h-16 grid-cols-[1fr_auto_1fr] items-center lg:h-20">
            <div className="flex items-center gap-5">
              <button className="lg:hidden" aria-label={dict.nav.menu} onClick={() => setMenu(true)}><MenuIcon width={22} height={22} /></button>
              <button className="hidden lg:block" aria-label={dict.nav.search} onClick={() => setSearch((s) => !s)}><SearchIcon /></button>
              <div className="hidden lg:block"><PrefsSelector compact /></div>
            </div>
            <Link href={href("/", locale)} className="font-serif text-[22px] font-normal tracking-[0.34em] sm:text-[26px] lg:text-[30px]" aria-label="RONA BYTYQI">
              RONA&nbsp;BYTYQI
            </Link>
            <div className="flex items-center justify-end gap-4 sm:gap-5">
              <button className="lg:hidden" aria-label={dict.nav.search} onClick={() => setSearch((s) => !s)}><SearchIcon /></button>
              <Link href={href("/account", locale)} aria-label={dict.nav.account} className="hidden sm:block"><UserIcon /></Link>
              <Link href={href("/wishlist", locale)} aria-label={dict.nav.wishlist} className="relative hidden sm:block">
                <HeartIcon />
                {wish.ids.length > 0 && <span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full bg-gold" />}
              </Link>
              <button onClick={() => cart.setOpen(true)} aria-label={`${dict.nav.bag} (${cart.count})`} className="relative">
                <BagIcon />
                {cart.count > 0 && (
                  <span className={clsx("absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-medium", transparent ? "bg-ivory text-ink" : "bg-ink text-ivory")}>
                    {cart.count}
                  </span>
                )}
              </button>
            </div>
          </div>
          <nav className="hidden h-11 items-center justify-center gap-9 lg:flex" aria-label="Main">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className={clsx("link-underline text-[11px] uppercase tracking-[0.22em]", path === n.href && "after:scale-x-100")}>
                {n.label}
              </Link>
            ))}
          </nav>
        </div>
        {search && <SearchBar onClose={() => setSearch(false)} />}
      </header>
      </div>
      <MobileMenu open={menu} onClose={() => setMenu(false)} />
    </>
  );
}

function SearchBar({ onClose }: { onClose: () => void }) {
  const { dict, locale } = useStore();
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="absolute inset-x-0 top-full border-b border-line bg-ivory text-ink animate-[fade-in_.4s_ease]">
      <form className="container-luxe flex items-center gap-4 py-5" onSubmit={(e) => {
        e.preventDefault();
        const q = new FormData(e.currentTarget).get("q")?.toString().trim();
        if (q) router.push(`${href("/shop", locale)}?q=${encodeURIComponent(q)}`);
      }}>
        <SearchIcon className="shrink-0 text-stone" />
        <input ref={ref} name="q" type="search" placeholder={dict.shop.searchPlaceholder} className="w-full bg-transparent font-serif text-2xl font-light outline-none placeholder:text-mist sm:text-3xl" />
        <button type="button" onClick={onClose} aria-label={dict.common.close}><CloseIcon /></button>
      </form>
    </div>
  );
}

function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { dict, locale } = useStore();
  const nav = useNav();
  return (
    <div className={clsx("fixed inset-0 z-50 lg:hidden", open ? "pointer-events-auto" : "pointer-events-none")} aria-hidden={!open}>
      <div className={clsx("absolute inset-0 bg-ink/30 transition-opacity duration-500", open ? "opacity-100" : "opacity-0")} onClick={onClose} />
      <div className={clsx("absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-ivory transition-transform duration-500 ease-[var(--ease-luxe)]", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex h-16 items-center justify-between px-6">
          <span className="font-serif text-lg tracking-[0.3em]">RONA BYTYQI</span>
          <button onClick={onClose} aria-label={dict.nav.close}><CloseIcon /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-6 pt-4">
          {[{ href: href("/", locale), label: dict.nav.home }, ...nav].map((n, i) => (
            <Link key={n.href} href={n.href} onClick={onClose} className="block border-b border-line py-4 font-serif text-[26px] font-light" style={{ animationDelay: `${i * 40}ms` }}>
              {n.label}
            </Link>
          ))}
          <div className="mt-8 flex flex-col gap-4 text-[12px] uppercase tracking-[0.18em] text-charcoal">
            <Link href={href("/account", locale)} onClick={onClose} className="flex items-center gap-3"><UserIcon width={18} />{dict.nav.account}</Link>
            <Link href={href("/wishlist", locale)} onClick={onClose} className="flex items-center gap-3"><HeartIcon width={18} />{dict.nav.wishlist}</Link>
          </div>
        </nav>
        <div className="border-t border-line px-6 py-5"><PrefsSelector /></div>
      </div>
    </div>
  );
}

/** Language + currency selector (saved as cookies, then the page is refreshed). */
export function PrefsSelector({ compact }: { compact?: boolean }) {
  const { dict, locale, currency, displayCurrencies } = useStore();
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();

  const changeLocale = (l: Locale) => start(async () => {
    await savePreferences({ locale: l });
    router.push(path.replace(/^\/(en|sq)(?=\/|$)/, `/${l}`) + window.location.search);
  });
  const changeCurrency = (c: string) => start(async () => {
    await savePreferences({ currency: c });
    router.refresh();
  });

  return (
    <div className={clsx("flex items-center gap-3 text-[11px] uppercase tracking-[0.16em]", pending && "opacity-60")}>
      <label className="sr-only" htmlFor={`loc-${compact}`}>{dict.common.language}</label>
      <select id={`loc-${compact}`} value={locale} onChange={(e) => changeLocale(e.target.value as Locale)} className="cursor-pointer bg-transparent uppercase outline-none">
        {locales.map((l) => <option key={l} value={l} className="text-ink">{compact ? l.toUpperCase() : localeNames[l]}</option>)}
      </select>
      <span className="opacity-40">/</span>
      <label className="sr-only" htmlFor={`cur-${compact}`}>{dict.common.currency}</label>
      <select id={`cur-${compact}`} value={currency} onChange={(e) => changeCurrency(e.target.value)} className="cursor-pointer bg-transparent uppercase outline-none">
        {displayCurrencies.map((c) => <option key={c} value={c} className="text-ink">{c}</option>)}
      </select>
    </div>
  );
}
