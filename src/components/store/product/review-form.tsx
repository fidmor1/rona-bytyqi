"use client";
import { useActionState, useState } from "react";
import { submitReview, type FormState } from "@/app/[locale]/actions";
import { StarIcon } from "../icons";
import { useStore } from "../providers";

export function ReviewForm({ productId }: { productId: string }) {
  const { dict } = useStore();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [state, action, pending] = useActionState<FormState, FormData>(submitReview, { ok: false });
  if (state.ok) return <p className="font-serif text-xl italic">{dict.reviews.thanks}</p>;
  if (!open) return <button onClick={() => setOpen(true)} className="btn-outline">{dict.product.writeReview}</button>;
  return (
    <form action={action} className="grid max-w-xl gap-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="rating" value={rating} />
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <div>
        <span className="label">{dict.reviews.rating}</span>
        <div className="flex gap-1 text-gold">
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} onClick={() => setRating(n)} aria-label={`${n}/5`}><StarIcon filled={n <= rating} width={22} /></button>
          ))}
        </div>
      </div>
      <label><span className="label">{dict.reviews.name}</span><input name="author_name" required minLength={2} maxLength={80} className="field" /></label>
      <label><span className="label">{dict.reviews.headline} <span className="text-mist">({dict.common.optional})</span></span><input name="title" maxLength={120} className="field" /></label>
      <label><span className="label">{dict.reviews.body}</span><textarea name="body" required minLength={10} maxLength={3000} rows={4} className="field" /></label>
      {state.error && <p className="text-sm text-danger">{state.error === "rate" ? dict.checkout.errors.rate_limited : dict.common.error}</p>}
      <div><button disabled={pending} className="btn-primary">{dict.reviews.submit}</button></div>
    </form>
  );
}
