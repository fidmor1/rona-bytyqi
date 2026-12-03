"use client";
import { saveSocial } from "@/app/admin/(panel)/content/actions";
import { Field, ui } from "@/components/admin/ui";
import { ActionForm, Result, Submit } from "@/components/admin/products/form-kit";

export function SocialForm({ handle, posts }: { handle: string; posts: string[] }) {
  return (
    <ActionForm action={saveSocial} className="space-y-5">
      {(state) => (
        <>
          <Field label="Instagram username" hint="Without @. Used for the “Follow us” link.">
            <div className="flex items-center"><span className="mr-2 text-stone">@</span><input name="instagram_handle" defaultValue={handle} className={ui.input} placeholder="ronabytyqi" /></div>
          </Field>
          <Field label="Posts to show on the homepage" hint="Paste one Instagram post link per line (instagram.com/p/… or /reel/…), up to 12. Open the post on Instagram and copy the address.">
            <textarea name="instagram_embed_posts" defaultValue={posts.join("\n")} rows={8} className={`${ui.textarea} font-mono text-xs`} placeholder="https://www.instagram.com/p/XXXXXXXXX/" />
          </Field>
          <div className="flex items-center gap-3"><Submit>Save</Submit><Result state={state} /></div>
        </>
      )}
    </ActionForm>
  );
}
