/** Shared constants for the Website Content admin (safe for client and server). */
export const HOME_SECTIONS = ["featured", "new_arrivals", "best_sellers", "collections", "category_blocks", "special_offers", "reviews", "instagram", "newsletter"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

export const SECTION_INFO: Record<HomeSection, { label: string; hint: string; toggle: boolean }> = {
  featured: { label: "Featured dresses", hint: "The products you pick below. Hidden when none are picked.", toggle: false },
  new_arrivals: { label: "New arrivals", hint: "Products marked “New”.", toggle: true },
  best_sellers: { label: "Best sellers", hint: "Products marked “Best seller”.", toggle: true },
  collections: { label: "Collections", hint: "Collections marked “Featured”.", toggle: true },
  category_blocks: { label: "Category tiles", hint: "Choose up to 6 categories below. Hidden when none are chosen.", toggle: false },
  special_offers: { label: "Special offers", hint: "Products with a sale price.", toggle: true },
  reviews: { label: "Customer reviews", hint: "Reviews you marked “Show on homepage”.", toggle: true },
  instagram: { label: "Instagram", hint: "Posts from the Instagram settings.", toggle: true },
  newsletter: { label: "Newsletter sign-up", hint: "E-mail sign-up form.", toggle: true },
};

export const BANNER_PLACEMENTS: { value: string; label: string; hint: string }[] = [
  { value: "announcement", label: "Announcement bar", hint: "Thin text bar at the very top of every page." },
  { value: "home_promo", label: "Homepage promotion", hint: "Large image block on the homepage." },
  { value: "home_secondary", label: "Homepage secondary", hint: "Smaller block further down the homepage." },
  { value: "shop_top", label: "Top of shop", hint: "Above the product grid in the shop." },
];
