#!/usr/bin/env node
/**
 * Applies supabase/migrations/*.sql to a HOSTED Supabase project over HTTPS,
 * using the Supabase Management API (for environments where a direct
 * Postgres connection is not possible). Already-applied migrations are
 * skipped; the history is kept in supabase_migrations.schema_migrations,
 * the same table the Supabase CLI uses, so `supabase db push` keeps working.
 *
 *   SUPABASE_ACCESS_TOKEN=… node scripts/apply-migrations-remote.mjs <project-ref>
 */
import { readdirSync, readFileSync } from "node:fs";

const ref = process.argv[2];
if (!ref || !/^[a-z0-9]{20}$/.test(ref)) { console.error("Usage: node scripts/apply-migrations-remote.mjs <project-ref>"); process.exit(1); }
// In a cloud session the network proxy adds the real token; elsewhere set SUPABASE_ACCESS_TOKEN.
const token = process.env.SUPABASE_ACCESS_TOKEN ?? "set-by-proxy";

async function sql(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ query }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : [];
}
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

await sql(`create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);`);
const done = new Set((await sql("select version from supabase_migrations.schema_migrations")).map((r) => r.version));
const dir = new URL("../supabase/migrations/", import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  const [version, ...rest] = f.replace(/\.sql$/, "").split("_");
  if (done.has(version)) { console.log(`  = ${f}`); continue; }
  const body = readFileSync(new URL(f, dir), "utf8");
  process.stdout.write(`  + ${f} … `);
  await sql(`begin;\n${body}\n;\ninsert into supabase_migrations.schema_migrations (version, name, statements) values (${lit(version)}, ${lit(rest.join("_"))}, array[]::text[]);\ncommit;`);
  console.log("ok");
}
console.log("Migrations up to date.");
