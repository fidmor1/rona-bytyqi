/**
 * Courier modules. Each carrier can provide public tracking links and,
 * once a business account with API access is in place, rate quotes,
 * label creation and tracking updates. Until credentials are configured,
 * prices come from Admin > Shipping and labels are created in the carrier's
 * own portal; the tracking number is then entered on the order.
 */
export interface CarrierModule {
  id: string;
  name: string;
  trackingUrl(trackingNumber: string): string | null;
  /** Environment variables required for API features (quotes / labels / tracking). */
  apiEnv: string[];
  apiImplemented: boolean;
}

const enc = encodeURIComponent;

export const CARRIERS: CarrierModule[] = [
  {
    id: "dhl", name: "DHL Express",
    trackingUrl: (n) => `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${enc(n)}`,
    apiEnv: ["DHL_API_KEY", "DHL_API_SECRET", "DHL_ACCOUNT_NUMBER"], apiImplemented: false,
  },
  {
    id: "fedex", name: "FedEx",
    trackingUrl: (n) => `https://www.fedex.com/fedextrack/?trknbr=${enc(n)}`,
    apiEnv: ["FEDEX_CLIENT_ID", "FEDEX_CLIENT_SECRET", "FEDEX_ACCOUNT_NUMBER"], apiImplemented: false,
  },
  {
    id: "tnt", name: "TNT (FedEx)",
    trackingUrl: (n) => `https://www.tnt.com/express/en_gc/site/shipping-tools/tracking.html?searchType=con&cons=${enc(n)}`,
    apiEnv: [], apiImplemented: false,
  },
  {
    id: "ups", name: "UPS",
    trackingUrl: (n) => `https://www.ups.com/track?tracknum=${enc(n)}`,
    apiEnv: ["UPS_CLIENT_ID", "UPS_CLIENT_SECRET", "UPS_ACCOUNT_NUMBER"], apiImplemented: false,
  },
  {
    id: "post", name: "Postal service",
    trackingUrl: () => null,
    apiEnv: [], apiImplemented: false,
  },
  {
    id: "manual", name: "Other courier",
    trackingUrl: () => null,
    apiEnv: [], apiImplemented: false,
  },
];

export function getCarrier(id: string): CarrierModule {
  return CARRIERS.find((c) => c.id === id) ?? CARRIERS[CARRIERS.length - 1];
}

export function trackingUrlFor(carrierId: string, trackingNumber: string | null | undefined, customUrl?: string | null): string | null {
  if (customUrl) return customUrl;
  if (!trackingNumber) return null;
  return getCarrier(carrierId).trackingUrl(trackingNumber.trim());
}
