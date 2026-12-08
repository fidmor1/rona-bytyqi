"use client";
import { useActionState } from "react";
import { signInAdmin } from "./actions";
import { ui } from "@/components/admin/ui";

export function LoginForm({ next, initialError, allowUsername }: { next: string; initialError?: string; allowUsername?: boolean }) {
  const [state, action, pending] = useActionState(signInAdmin, { error: initialError ?? null });
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="mb-1.5 block text-[11px] uppercase tracking-[0.14em] text-stone">{allowUsername ? "E-mail or user name" : "E-mail"}</span>
        <input name="email" type={allowUsername ? "text" : "email"} autoComplete="username" autoCapitalize="none" spellCheck={false} required className={ui.input} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[11px] uppercase tracking-[0.14em] text-stone">Password</span>
        <input name="password" type="password" autoComplete="current-password" required className={ui.input} />
      </label>
      {state.error && <p className="text-sm text-danger">{state.error}</p>}
      <button disabled={pending} className={`${ui.btnPrimary} w-full h-12`}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
