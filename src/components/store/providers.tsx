"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Locale } from "@/lib/i18n/config";
import type { Currency } from "@/lib/money";

/* ---------------- Store context (locale, currency, rates, dictionary) ---------------- */

export interface StoreCtx {
  locale: Locale;
  dict: Dictionary;
  currency: Currency;
  rates: Record<string, number>;
  displayCurrencies: string[];
  country: string | null;
  settings: { whatsapp: string; instagram: string; supportEmail: string; ga4: string; pixel: string };
}

const StoreContext = createContext<StoreCtx | null>(null);
export function useStore() {
  const v = useContext(StoreContext);
  if (!v) throw new Error("useStore outside StoreProvider");
  return v;
}

/* ---------------- Cart ---------------- */

export interface CartLine {
  variantId: string;
  productId: string;
  slug: string;
  name: Record<string, string | undefined>;
  image: string | null;
  size: string;
  color: string;
  priceEurCents: number;
  compareAtEurCents: number | null;
  regional: { currency: string; price_cents: number; sale_price_cents: number | null }[];
  fulfilmentType: "ready_to_ship" | "made_to_order";
  quantity: number;
  customMeasurements?: Record<string, string> | null;
}

interface CartCtx {
  lines: CartLine[];
  count: number;
  ready: boolean;
  add: (line: CartLine) => void;
  setQuantity: (key: string, qty: number) => void;
  remove: (key: string) => void;
  replace: (lines: CartLine[]) => void;
  clear: () => void;
  open: boolean;
  setOpen: (v: boolean) => void;
}

export const lineKey = (l: Pick<CartLine, "variantId" | "customMeasurements">) =>
  l.customMeasurements && Object.keys(l.customMeasurements).length ? `${l.variantId}:${JSON.stringify(l.customMeasurements)}` : l.variantId;

const CartContext = createContext<CartCtx | null>(null);
export function useCart() {
  const v = useContext(CartContext);
  if (!v) throw new Error("useCart outside provider");
  return v;
}

const CART_KEY = "rb_cart_v1";
const WISHLIST_KEY = "rb_wishlist_v1";
const CONSENT_KEY = "rb_consent_v1";

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeLS(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode) */
  }
}

/* ---------------- Wishlist ---------------- */

interface WishlistCtx {
  ids: string[];
  ready: boolean;
  has: (productId: string) => boolean;
  toggle: (productId: string) => void;
}
const WishlistContext = createContext<WishlistCtx | null>(null);
export function useWishlist() {
  const v = useContext(WishlistContext);
  if (!v) throw new Error("useWishlist outside provider");
  return v;
}

/* ---------------- Cookie consent ---------------- */

export interface Consent {
  analytics: boolean;
  marketing: boolean;
  decided: boolean;
}
interface ConsentCtx {
  consent: Consent;
  setConsent: (c: Omit<Consent, "decided">) => void;
  reopen: () => void;
  bannerOpen: boolean;
}
const ConsentContext = createContext<ConsentCtx | null>(null);
export function useConsent() {
  const v = useContext(ConsentContext);
  if (!v) throw new Error("useConsent outside provider");
  return v;
}

export function StoreProviders({ value, children }: { value: StoreCtx; children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [wish, setWish] = useState<string[]>([]);
  const [consent, setConsentState] = useState<Consent>({ analytics: false, marketing: false, decided: true });
  const [bannerOpen, setBannerOpen] = useState(false);

  useEffect(() => {
    setLines(readLS<CartLine[]>(CART_KEY, []));
    setWish(readLS<string[]>(WISHLIST_KEY, []));
    const c = readLS<Consent | null>(CONSENT_KEY, null);
    setConsentState(c ?? { analytics: false, marketing: false, decided: false });
    setBannerOpen(!c);
    setReady(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_KEY) setLines(readLS<CartLine[]>(CART_KEY, []));
      if (e.key === WISHLIST_KEY) setWish(readLS<string[]>(WISHLIST_KEY, []));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const persist = useCallback((next: CartLine[]) => {
    setLines(next);
    writeLS(CART_KEY, next);
  }, []);

  const cart = useMemo<CartCtx>(() => ({
    lines,
    ready,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    add: (line) => {
      const key = lineKey(line);
      const existing = lines.find((l) => lineKey(l) === key);
      persist(existing
        ? lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.min(20, l.quantity + line.quantity) } : l))
        : [...lines, line]);
    },
    setQuantity: (key, qty) => persist(lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.max(1, Math.min(20, qty)) } : l))),
    remove: (key) => persist(lines.filter((l) => lineKey(l) !== key)),
    replace: (next) => persist(next),
    clear: () => persist([]),
    open,
    setOpen,
  }), [lines, ready, open, persist]);

  const wishlist = useMemo<WishlistCtx>(() => ({
    ids: wish,
    ready,
    has: (id) => wish.includes(id),
    toggle: (id) => {
      const next = wish.includes(id) ? wish.filter((x) => x !== id) : [...wish, id];
      setWish(next);
      writeLS(WISHLIST_KEY, next);
    },
  }), [wish, ready]);

  const consentCtx = useMemo<ConsentCtx>(() => ({
    consent,
    bannerOpen,
    setConsent: (c) => {
      const next = { ...c, decided: true };
      setConsentState(next);
      writeLS(CONSENT_KEY, next);
      setBannerOpen(false);
    },
    reopen: () => setBannerOpen(true),
  }), [consent, bannerOpen]);

  return (
    <StoreContext.Provider value={value}>
      <ConsentContext.Provider value={consentCtx}>
        <WishlistContext.Provider value={wishlist}>
          <CartContext.Provider value={cart}>{children}</CartContext.Provider>
        </WishlistContext.Provider>
      </ConsentContext.Provider>
    </StoreContext.Provider>
  );
}
