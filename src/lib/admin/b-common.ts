import "server-only";
import { parseDbError } from "@/lib/server/db-errors";
import type { I18nText } from "@/lib/i18n/config";

export type { ActionState } from "@/lib/admin/b-types";

const CODE_MESSAGES: Record<string, string> = {
  NOT_PAID: "This order has not been paid yet.",
  NOT_FOUND: "The record could not be found. It may have been removed.",
  FORBIDDEN: "You do not have permission to do this.",
  INVENTORY_CONSTRAINT: "Stock cannot go below zero or below the reserved quantity.",
};

/** Turns a Supabase / database error into a sentence the owner can act on. */
export function friendlyDbError(error: { message?: string; code?: string } | null | undefined, fallback = "Something went wrong. Please try again."): string {
  if (!error) return fallback;
  const be = parseDbError(error);
  if (be) {
    if (be.detail) return `${CODE_MESSAGES[be.code] ? CODE_MESSAGES[be.code] + " " : ""}${be.detail.charAt(0).toUpperCase()}${be.detail.slice(1)}`.trim();
    return CODE_MESSAGES[be.code] ?? fallback;
  }
  if (error.code === "23505") return "This value already exists. Please choose a different one.";
  if (error.code === "23503") return "This record is still in use elsewhere and cannot be removed.";
  if (error.code === "23514") return "One of the values is not allowed. Please check the form.";
  if (error.code === "42501") return "You do not have permission to do this.";
  return fallback;
}

export function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function optStr(form: FormData, key: string): string | null {
  const v = str(form, key);
  return v === "" ? null : v;
}

export function bool(form: FormData, key: string): boolean {
  const v = form.get(key);
  return v === "on" || v === "true" || v === "1";
}

export function optInt(form: FormData, key: string): number | null {
  const v = str(form, key);
  if (v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
}

/** "12.50" / "12,50" -> 1250. Returns null for empty input and NaN when invalid. */
export function parseMoney(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = input.trim().replace(/\s/g, "").replace(",", ".");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}

/** Reads {name}_en / {name}_sq fields into a translatable jsonb value. */
export function i18nFrom(form: FormData, name: string): I18nText {
  return { en: str(form, `${name}_en`), sq: str(form, `${name}_sq`) };
}

/** Removes characters that would break a PostgREST .or() filter. */
export function cleanSearch(q: string | undefined | null): string {
  return (q ?? "").replace(/[,()%*\\]/g, " ").trim().slice(0, 80);
}

export function asArray<T>(v: T | T[] | null | undefined): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}
