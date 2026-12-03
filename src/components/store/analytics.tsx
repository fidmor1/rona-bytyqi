"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useConsent, useStore } from "./providers";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/** Loads GA4 and Meta Pixel only after the visitor consents (GDPR / ePrivacy). */
export function Analytics() {
  const { settings } = useStore();
  const { consent } = useConsent();
  const path = usePathname();
  const ga = consent.analytics && /^G-[A-Z0-9]+$/.test(settings.ga4) ? settings.ga4 : null;
  const pixel = consent.marketing && /^[0-9]{6,20}$/.test(settings.pixel) ? settings.pixel : null;

  useEffect(() => {
    if (ga) window.gtag?.("event", "page_view", { page_path: path });
    if (pixel) window.fbq?.("track", "PageView");
  }, [path, ga, pixel]);

  return (
    <>
      {ga && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${ga}',{anonymize_ip:true,send_page_view:false});`}</Script>
        </>
      )}
      {pixel && (
        <Script id="meta-pixel" strategy="afterInteractive">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixel}');`}</Script>
      )}
    </>
  );
}

/** E-commerce events (no-ops without consent). */
export function track(event: "view_item" | "add_to_cart" | "begin_checkout" | "purchase" | "add_to_wishlist", data: Record<string, unknown>) {
  window.gtag?.("event", event, data);
  const fb = { view_item: "ViewContent", add_to_cart: "AddToCart", begin_checkout: "InitiateCheckout", purchase: "Purchase", add_to_wishlist: "AddToWishlist" }[event];
  window.fbq?.("track", fb, data);
}
