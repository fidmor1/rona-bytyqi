"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { href } from "@/lib/i18n/config";
import { wishlistProducts } from "@/app/[locale]/actions";
import type { ProductCardData } from "@/lib/storefront/catalog";
import { ProductGrid } from "./product-rail";
import { useStore, useWishlist } from "./providers";

export function WishlistView() {
  const { dict, locale } = useStore();
  const wish = useWishlist();
  const [items, setItems] = useState<ProductCardData[] | null>(null);
  const key = wish.ids.join(",");
  useEffect(() => {
    if (!wish.ready) return;
    wishlistProducts(wish.ids).then(setItems).catch(() => setItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wish.ready, key]);
  if (items === null) return <div className="mt-10 h-60 animate-pulse bg-porcelain" />;
  if (!items.length) return (
    <div className="mt-10">
      <p className="font-serif text-2xl italic text-stone">{dict.wishlist.empty}</p>
      <Link href={href("/shop", locale)} className="btn-primary mt-8">{dict.cart.continueShopping}</Link>
    </div>
  );
  return <div className="mt-10"><ProductGrid products={items} /></div>;
}
