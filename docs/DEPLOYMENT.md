# Deployment

## Private test site

A password-protected copy of the shop and admin for reviewing the design and
trying the admin. It uses its own Supabase project, so nothing touches the
live shop later.

### What is needed

| Service  | Used for                          | Plan for testing |
|----------|-----------------------------------|------------------|
| GitHub   | Holds the code                    | Free, private repository |
| Supabase | Database, sign-in, photo storage  | Free plan, one project in an EU region (e.g. Frankfurt) |
| Vercel   | Runs the website                  | Hobby works for a private test; the live shop needs Pro (commercial use, frequent scheduled jobs) |

### Steps

1. **Supabase project** — create a project (EU region). Note the project ref
   (the `xxxxxxxxxxxxxxxxxxxx` in `https://xxxxxxxxxxxxxxxxxxxx.supabase.co`).
2. **Database** — apply the migrations over HTTPS with a Supabase personal
   access token:

   ```bash
   SUPABASE_ACCESS_TOKEN=… node scripts/apply-migrations-remote.mjs <project-ref>
   ```

   (`supabase db push` also works where a direct database connection is possible.)
3. **Test content** — the seed scripts refuse hosted projects unless told the
   project is a test site:

   ```bash
   export NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   export SUPABASE_SERVICE_ROLE_KEY=…          # Supabase → Project settings → API keys
   node scripts/seed-demo.mjs --remote-test-site <project-ref>     # prints a strong admin password once
   node scripts/seed-photos.mjs --remote-test-site <project-ref>   # optional, photos from local-assets/photos
   node scripts/seed-hero-video.mjs local-assets/video/hero.mp4 poster.jpg --remote-test-site <project-ref>
   ```

   Never run these against the live shop's project.
4. **Vercel project** — environment variables:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase publishable (anon) key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret (service role) key — server only |
   | `NEXT_PUBLIC_SITE_URL` | the test address, e.g. `https://rona-bytyqi-test.vercel.app` |
   | `ORDER_TOKEN_SECRET` | 32+ random characters |
   | `CRON_SECRET` | 32+ random characters |
   | `SITE_ACCESS_USER` | e.g. `preview` |
   | `SITE_ACCESS_PASSWORD` | a strong password shared with the reviewers |
   | `ADMIN_LOGIN_DOMAIN` | test site only, e.g. `demo.local` — lets `admin` be typed instead of `admin@demo.local`. Never set on the live shop |
   | `SITE_ACCESS_LINK_TOKEN` | optional, 16+ random characters — enables the shareable access link |

   Deploy with the test cron schedule (Hobby allows daily jobs only). Vercel's
   build reads `vercel.json` from the uploaded files, so swap the test schedule
   in for the upload and put the original back afterwards:

   ```bash
   cp vercel.json /tmp/vercel.json.bak && cp vercel.test.json vercel.json
   npx vercel deploy --prod
   cp /tmp/vercel.json.bak vercel.json
   ```
5. **Supabase → Authentication → URL configuration** — set the Site URL to the
   test address and add `<test address>/**` to the redirect URLs.

### How the test site behaves

- Every page (shop and admin) first asks for `SITE_ACCESS_USER` /
  `SITE_ACCESS_PASSWORD` in the browser's sign-in box; search engines are told
  not to index it, `robots.txt` disallows everything and the sitemap is empty.
- With `SITE_ACCESS_LINK_TOKEN` set, `https://<test address>/?access=<token>`
  lets a browser in without the sign-in box (remembered for 30 days), so the
  shop can be seen exactly as a customer sees it. Change the token to cut off
  everyone who used the old link.
- The admin additionally needs its own sign-in (the seeded test admin).
- **Card payments are switched off**: the local test gateway only runs in
  development, and the bank's card gateway is not connected yet. Orders can be
  placed with the manual Western Union method, which never marks an order as
  paid by itself.
- No e-mails are sent until an e-mail provider is configured.
- Scheduled jobs (reservation expiry, e-mails, exchange rates) run once a day.

Remove `SITE_ACCESS_PASSWORD` only for the real launch, on the live project.
