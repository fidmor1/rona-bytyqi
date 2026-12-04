/**
 * Decides whether a seed script may write to the database in .env / env vars.
 *  - A local Supabase (127.0.0.1 / localhost) is always allowed.
 *  - A hosted project is allowed ONLY with `--remote-test-site <project-ref>`,
 *    where the ref must match the URL. Use this for a private test deployment,
 *    never for the live shop: the scripts write demo/test content.
 */
export function checkTarget(url, argv = process.argv) {
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url ?? "")) return { remote: false };
  const i = argv.indexOf("--remote-test-site");
  const ref = i >= 0 ? argv[i + 1] : null;
  if (ref && new URL(url).hostname === `${ref}.supabase.co`) {
    console.log(`Writing TEST content to the hosted test project ${ref}.`);
    return { remote: true, ref };
  }
  console.error(`Refusing to write demo/test content to ${url}.\nFor a private test site run again with --remote-test-site <project-ref>.`);
  process.exit(1);
}
/** Arguments without the --remote-test-site flag and its value. */
export function plainArgs(argv = process.argv) {
  const out = []; for (let i = 2; i < argv.length; i++) { if (argv[i] === "--remote-test-site") { i++; continue; } out.push(argv[i]); }
  return out;
}
/** Reads .env.local unless the variables are already set (e.g. for a hosted test project). */
export async function loadEnv() {
  const { readFileSync, existsSync } = await import("node:fs");
  const file = new URL("../../.env.local", import.meta.url);
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}
