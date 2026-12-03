import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { thumbUrl } from "@/lib/admin/catalog";
import { tr } from "@/lib/i18n/config";
import { Notice, PageHeader, StatusBadge } from "@/components/admin/ui";
import { ProductEditForm } from "@/components/admin/products/product-edit-form";
import { VariantsEditor } from "@/components/admin/products/variants-editor";
import { ImagesManager } from "@/components/admin/products/images-manager";
import { ProductActions } from "@/components/admin/products/product-actions";

export const metadata = { title: "Edit dress" };

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireAdmin("products");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await createClient();
  const [{ data: product }, { data: images }, { data: variants }, { data: categories }, { data: collections }, { data: productCollections }, { data: prices }, { data: guides }] = await Promise.all([
    db.from("products").select("*").eq("id", id).maybeSingle(),
    db.from("product_images").select("*").eq("product_id", id).order("sort_order"),
    db.from("product_variants").select("*, inventory_levels(on_hand, reserved)").eq("product_id", id).order("sort_order"),
    db.from("categories").select("id, name").order("sort_order"),
    db.from("collections").select("id, name").order("sort_order"),
    db.from("product_collections").select("collection_id").eq("product_id", id),
    db.from("product_prices").select("*").eq("product_id", id),
    db.from("size_guides").select("id, name").order("name"),
  ]);
  if (!product) notFound();

  const imgs = (images ?? []).map((i) => ({ id: i.id, url: thumbUrl(i, 640)!, alt: i.alt ?? {}, color: i.color, width: i.width, height: i.height }));
  const colours = [...new Set((variants ?? []).map((v) => v.color))];

  return (
    <>
      <PageHeader
        title={tr(product.name, "en")}
        back={{ href: "/admin/products", label: "Products" }}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={product.status} /> <span>SKU {product.sku}</span>
          {product.status === "published" && <Link href={`/en/product/${product.slug}`} target="_blank" className="underline underline-offset-4">View in shop ↗</Link>}</span>}
        actions={<ProductActions id={product.id} status={product.status} />}
      />
      {sp.created && <div className="mb-6"><Notice tone="ok">The dress was created{product.status === "published" ? " and is live in the shop" : " as a draft"}. Add more details below whenever you like.</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-6">
          <ProductEditForm
            product={product}
            categories={(categories ?? []).map((c) => ({ id: c.id, name: tr(c.name, "en") }))}
            collections={(collections ?? []).map((c) => ({ id: c.id, name: tr(c.name, "en") }))}
            selectedCollections={(productCollections ?? []).map((c) => c.collection_id)}
            prices={prices ?? []}
            sizeGuides={guides ?? []}
          />
          <VariantsEditor
            productId={product.id}
            fulfilment={product.fulfilment_type}
            variants={(variants ?? []).map((v) => ({
              id: v.id, sku: v.sku, size: v.size, color: v.color, color_hex: v.color_hex, price_override_cents: v.price_override_cents, is_active: v.is_active,
              available: (v.inventory_levels ?? []).reduce((s: number, l: { on_hand: number; reserved: number }) => s + l.on_hand - l.reserved, 0),
              on_hand: (v.inventory_levels ?? []).reduce((s: number, l: { on_hand: number }) => s + l.on_hand, 0),
            }))}
          />
        </div>
        <div className="space-y-6">
          <ImagesManager productId={product.id} images={imgs} colours={colours} />
        </div>
      </div>
    </>
  );
}
