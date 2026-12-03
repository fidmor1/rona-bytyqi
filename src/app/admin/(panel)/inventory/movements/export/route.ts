import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { loadMovements, REASON_LABELS } from "@/lib/admin/a-movements";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // prevent spreadsheet formula injection
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: NextRequest) {
  await requireAdmin("inventory");
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const rows = await loadMovements(sp, 20000);
  const header = ["date", "sku", "product", "size", "colour", "reason", "stock_change", "reserved_change", "stock_after", "reserved_after", "note", "by"];
  const lines = [header.join(",")].concat(rows.map((m) => [
    m.at, m.sku, m.product, m.size, m.color, REASON_LABELS[m.reason] ?? m.reason, m.onHandChange, m.reservedChange, m.onHandAfter, m.reservedAfter, m.note, m.actor,
  ].map(cell).join(",")));
  return new NextResponse("﻿" + lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="stock-history-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
