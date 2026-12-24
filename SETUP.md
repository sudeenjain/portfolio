# Sudeen Jain H R — Portfolio: setup & operations

Vanilla HTML/CSS/JS (ES modules) + Supabase (Postgres, Auth, Storage, Realtime), hosted on Netlify.
One responsive site at the root, an installable admin PWA at `/admin`.

```
public/            publish source (build copies it to dist/)
  index.html, projects/, certificates/, badges/, experience/, 404.html
  admin/           admin app (PWA, noindex)
  js/ css/ fonts/ assets/
  _redirects  _headers  robots.txt  sitemap.xml  llms.txt  manifest.webmanifest
supabase/          schema.sql, storage-policies.sql, seed.sql, make-admin.sql,
                   legacy-lockdown.sql, tests/rls.test.mjs
tools/             build-seo.js (build + sitemap), vendor.js (re-vendor libs)
netlify/functions/ notify-message.js (optional email on new message)
netlify.toml
```

---

## 1. Supabase

You can reuse your existing project (`uvupqgbytsyaxtedlmto`) or create a new one.
`public/js/config.js` already holds that project's URL and **publishable (anon) key**. These are the only
values allowed in client code. Never put a `service_role` key in the browser or in git.

### 1.1 SQL Editor — run in this order

1. **Only if you reuse the old project:** `supabase/legacy-lockdown.sql`.
   The old policies were `FOR ALL TO authenticated USING (TRUE)`, so *any* signed-in user was effectively admin.
   This script drops them, revokes API access and renames the old tables to `legacy_*`. Nothing is deleted.
2. `supabase/schema.sql` — tables, `is_admin()`, triggers, RLS policies, grants, realtime.
3. `supabase/storage-policies.sql` — public bucket `portfolio` (10 MB, jpeg/png/webp/gif/pdf), admin-only writes.
4. `supabase/seed.sql` — all existing content (22 projects, 16 certificates, 7 badges, 5 experience entries, 14 skills, profile, site text).
5. Do step 2 of §1.2, then `supabase/make-admin.sql`.
6. `supabase/vault.sql` — the **Private docs** vault (private bucket + admin-only table). Run it after steps 2–3.

All files are idempotent; re-running them is safe.

### 1.2 Create the admin user (you choose the password)

1. Dashboard → **Authentication → Users → Add user → Create new user**.
2. Email `sudinhr1@gmail.com`, a **new** strong password that you type yourself, tick *Auto Confirm User*.
   No password appears in this repo, in SQL or in any doc.
3. Run `supabase/make-admin.sql`. It looks the user up by email and inserts them into `admin_users`.

### 1.3 Lock down sign-ups

Authentication → **Sign In / Providers → Email**:
- Turn **off** "Allow new users to sign up". The site has no register UI, and this closes the API route too.
- Leave **Confirm email** on.

Authentication → **Sessions**: leave *time-box* and *inactivity timeout* **unset** (or they will log you out).
The admin keeps you signed in with a refresh token until you press Logout.

Authentication → **Rate Limits / Attack Protection**: keep the defaults; enable **CAPTCHA** (Turnstile or hCaptcha) if you want
server-side brute-force protection. The 5-attempt lockout in the UI is a convenience only (see Security notes).

### 1.4 Storage

`storage-policies.sql` creates the `portfolio` bucket. Also open **Storage** and check for old buckets (especially `documents`).
Old private documents (ID cards, bank statements, etc.) were **not** migrated. Delete them there if you no longer need them.

### 1.5 Realtime

`schema.sql` adds `analytics_events` and `contact_messages` to the `supabase_realtime` publication (live visitors, unread badge).
Check Database → Replication if live numbers don't update.

### 1.6 Optional email notification

1. Netlify env vars: `WEBHOOK_SECRET` (random string), `RESEND_API_KEY`, `NOTIFY_TO`, optional `NOTIFY_FROM`.
2. Supabase → Database → **Webhooks** → new, table `contact_messages`, event *Insert*, HTTP POST to
   `https://<your-site>/.netlify/functions/notify-message`, header `x-webhook-secret: <same value>`.

---

## 2. Netlify

1. Push this folder to a Git repo (GitHub is fine as a repo host; no GitHub Pages involved) and **Add new site → Import**.
2. Settings are read from `netlify.toml`: build `node tools/build-seo.js`, publish `dist`, functions `netlify/functions`.
3. Environment variables:
   - `SITE_URL` — canonical URL, e.g. `https://sudeenjain.in` (no trailing slash). If unset, Netlify's `URL` is used.
   - Optional function vars above.
4. **Custom domain:** Domain management → Add domain → follow DNS instructions. Netlify issues the certificate;
   enable *Force HTTPS*. `_headers` already sends HSTS. Set `SITE_URL` to the final domain and redeploy.
5. The build copies `public/` → `dist/`, replaces `__SITE_URL__`, and regenerates `sitemap.xml`, `llms.txt` and the home
   title/description from Supabase. If Supabase is unreachable it falls back to the committed files. To refresh the sitemap after
   adding content, trigger a deploy (a Netlify build hook works) — page content itself needs no redeploy.
6. `_redirects` / `_headers` also work unchanged on Cloudflare Pages.

Local dev: `npm run dev` (static server), `npm run build`.

### Updating things later

| Task | How |
|---|---|
| Edit content, images, resume, social links | `/admin` → the matching section. Live immediately. |
| Rotate admin password | Admin → Settings → Change password, or Supabase → Authentication → Users → reset. Do it periodically and after any suspicion of leakage. |
| Rotate the publishable key | Supabase → Project Settings → API keys, then edit `public/js/config.js` and redeploy. |
| Update vendored libraries | `npm run vendor` |
| Stop tracking your own visits | Automatic: logging in to admin sets a `sj_no_track` flag in that browser. Also skipped: Do-Not-Track, bots. |

### Admin app / PWA

- Open `https://<site>/admin` (also works at `/anything/admin`). It is not linked from the public site.
- After login an **Install App** button appears (Chrome/Edge/Android). On iOS use Share → Add to Home Screen.
- iOS keeps separate storage for the installed app, so sign in once inside it.
- The installed app starts at the dashboard; offline you get the cached shell and an offline notice (data needs a connection).

---

## 3. Security notes

**Private docs vault (admin → Private docs):**
- Files live in the **private** bucket `vault` (`public = false`); there are no public URLs. The `private_docs` table and every
  `vault` object are readable/writable only when `is_admin()` is true. Anonymous visitors and other signed-in users get nothing
  (16 of the automated RLS checks cover this).
- Files are fetched with your admin session into memory, shown/downloaded from a temporary `blob:` URL that is revoked when the
  viewer closes. Nothing is written to the service-worker cache. Storage paths are random UUIDs; the real name is only in the table.
- The password **Unlock** screen (re-asked after 5 min idle, 1 min in the background, on reload, or via the Lock button) protects an
  unattended phone. It is a UI barrier; the real protection is RLS plus your device lock. Keep a screen lock on the phone.
- Not end-to-end encrypted: files are encrypted at rest by Supabase, but the project owner/Supabase can technically access them.
  For extremely sensitive originals (e.g. identity numbers), consider whether they belong online at all.
- Add up to 20 files at once, name each one, and put them in a category. Categories are yours: pick an existing one or choose *＋ New category…* (for example `10th`, `Marks card`). The chips above the list filter by category (with counts), and **Rename** on a chip renames it for every document in it. Spelling is merged, so `marks card` and `Marks Card` stay one category.
- Limits: 25 MB per file; PDF, JPG/PNG/WebP/GIF/HEIC, Word, Excel, PowerPoint, TXT, CSV. Images are stored as-is (no compression).

**Enforced by the database (cannot be bypassed from the browser):**

- RLS is on for every table. Admin status is `is_admin()` (a `SECURITY DEFINER` function reading `admin_users`), not a UI flag.
- **Anonymous users:** `SELECT` on *published* content only (drafts invisible); `INSERT` only on `contact_messages` and `analytics_events`.
  No update/delete anywhere; no read access to messages, analytics, `admin_users`, `app_secrets`.
- **Signed-in non-admin** (if sign-up were ever enabled or a user is created by mistake): same as anonymous. All write policies require
  `is_admin()`, so calling the REST API directly with their JWT is rejected. They also cannot add themselves to `admin_users`.
  Storage writes are admin-only as well.
- Contact/analytics inserts pass a trigger that forces server-side fields (not read, not starred, hashed IP, country from the
  edge header) and rate-limits (5 messages/hour/IP). Raw IPs are never stored.
- URL columns are CHECK-constrained to `http(s)://` (images may also be `/…`), blocking `javascript:` links.
- The bucket allows no SVG/HTML uploads, with a 10 MB limit.
- Analytics RPCs (`analytics_summary`, `live_visitors`) re-check `is_admin()` internally.
- 50 automated checks of these rules are in `supabase/tests/rls.test.mjs` (run against embedded Postgres).

**Enforced only by the UI / best effort:**

- Hiding `/admin` from navigation, `noindex`, and the SPA redirect — obscurity, not protection.
- The 5-failure / 15-minute login lockout, the honeypot and the form timing check are client-side; an attacker can skip them.
  The real limits are Supabase Auth rate limits (+ CAPTCHA if enabled) and the server-side insert rate limit.
- Form validation and the image compression/WebP conversion are conveniences; the DB constraints are the authority.
- Strict CSP (`script-src 'self'`, no inline script/style), `X-Frame-Options: DENY`, `Referrer-Policy` and HSTS are set in `_headers`.
- The publishable key is public by design. Its safety depends entirely on the RLS above.
- Code obfuscation was removed: it is not security.

---

## 4. Not done / decisions you should know about

- **Chatbot removed** (Gemini proxy + static knowledge base). It needed a secret key and had no place in this architecture.
- **GA4/GTM removed**, replaced by first-party analytics. The SEO page in admin has a card linking to Search Console / GA if you want them.
- **Old `documents` table (Aadhaar, PAN, bank statement, caste certificate) deliberately not migrated.** Check/delete the old storage bucket.
- `llms-full.txt` dropped; `llms.txt` kept and regenerated.
- **Verification was against mocks:** RLS tested on embedded Postgres; the admin and public UI tested with Playwright against a mocked PostgREST;
  Lighthouse run locally (all pages 98–100 in all four categories on mobile and desktop). Real Supabase Auth, Realtime and PWA install
  prompts have not been exercised against your live project, so run the checklist below once after deploying.
- Individual projects open in a modal with a shareable `?v=<slug>` link, not separate URLs.
- Resume download counter = count of `resume_download` analytics events.
- Offline mode shows the shell only.
- The login lockout is client-side only (see §3).
- The vault's password lock is client-side (a convenience for a shared or unattended phone), and files are not end-to-end encrypted.
- Inter is bundled under the SIL Open Font License.

---

## 5. Test checklist

**Admin / auth**
- [ ] `/admin` shows login; `/foo/bar/admin` also does, and the URL becomes `/admin/`.
- [ ] Wrong password shows a generic error; after 5 failures the form locks.
- [ ] A user other than `sudinhr1@gmail.com` (create one temporarily, then delete) is rejected/signed out.
- [ ] Anonymous REST call `POST /rest/v1/projects` returns 401/403; `GET /rest/v1/contact_messages` returns `[]` or 401.
- [ ] Close the browser, reopen `/admin`: still signed in. Logout, reload: login required again.
- [ ] No credentials appear in localStorage or the network log other than the Supabase token request.

**Private docs**
- [ ] Open Private docs: it asks for your password; a wrong one is refused. Unlock, add several files at once (use *Take photo* on the phone) into a new category, then filter by that category chip.
- [ ] View the image, open the PDF, download both (original file names), rename one, delete one.
- [ ] In a private window, `GET <supabase-url>/storage/v1/object/public/vault/<path>` returns an error, and `GET /rest/v1/private_docs` with only the anon key returns 401/`[]`.
- [ ] Close and reopen the installed app: the vault is locked again.

**Content**
- [ ] Add a project with an image: it appears **first** in admin and on `/projects`. Toggle Featured: landing shows 3–6.
- [ ] Drag (or focus the handle and use ↑/↓) to reorder; the order persists after reload. Unpublish: it disappears from the public site.
- [ ] Repeat for certificates, badges, experience.
- [ ] Edit profile / a site text / resume PDF: change shows on the public site without redeploy.
- [ ] Landing "View all →" buttons open `/projects`, `/certificates`, `/badges`, `/experience`; search, filter, sort and modal work.

**Messages & analytics**
- [ ] Submit the contact form: message appears in the inbox with an unread badge; star, read, reply (mailto), delete, CSV export.
- [ ] Visit the public site in a private window: live visitors and today's count rise; page view appears in top pages.

**PWA**
- [ ] Install App button appears after login; installed app opens straight to the dashboard.
- [ ] Offline (DevTools → Offline): the offline notice/shell appears instead of a browser error.

**Quality**
- [ ] Layout at 360 / 768 / 1024 / 1440 px has no horizontal scroll; dark/light toggle persists.
- [ ] Lighthouse ≥ 90 in all categories on `/`, `/projects/`, etc.
- [ ] After deploy: `/sitemap.xml` and `/robots.txt` show your domain, `/admin` is disallowed, and no `__SITE_URL__` remains in view-source.

---

## 6. Ordering: most recent first

Everywhere on the public site (landing page and the `/projects`, `/certificates`, `/badges`, `/experience` pages) items are shown
**most recent first**: experience marked *Currently ongoing* is on top, then by end/start date; certificates and badges by *Issued on*;
projects by *Project date* (or the day you added them). The landing page shows only the latest few (certificates 3–6, experience 1–6;
projects and badges are looping carousels of 3–12, default 8 — all set in Site content → Landing page) with a **View all →** button to the full page. Items without a date go after dated ones, in your drag order,
so **set the dates** (and tick *Currently ongoing* for what you are doing now). In Site content → Landing page you can switch on
*Featured items first* to show your Featured picks instead of the latest.

## 7. Logo and icons

The logo is your SJ monogram, traced to a vector (`public/assets/brand/logo.svg`) and used for the header, favicon set, Apple/PWA icons (site and admin) and the social preview image.

## 8. Landing-page motion (what to know)

`public/css/home.css` and `public/js/lib/fx.js` hold all landing-page effects (aurora background, parallax hero, floating skill chips,
skill tickers, count-up stats, scroll-drawn timeline, card spotlight, side dots, back-to-top). They are decorative only,
use transforms/opacity, are switched off by `prefers-reduced-motion`, and pointer effects run only on mouse devices.
To remove an effect, delete its rule in `home.css`; nothing else depends on it.

## Logo intro (ink draw-on)

On the home page the SJ tile outline draws itself, the monogram is pen-drawn and inked in, a shine passes over it, and the logo flies up into the header logo spot (about 3.5 s).

- Plays on every home page load and refresh. Add `?nointro` to the URL to skip it.
- Switch it off from Admin > Landing page > "Logo intro animation" (re-run `seed.sql` once to create the toggle). Visitors then skip it from their next visit on.
- Skipped automatically when the visitor prefers reduced motion. Pressing Esc also ends it.
- Code: `public/js/lib/intro.js`, the intro block in `public/css/home.css`, and the gate in `public/js/theme-init.js`. No inline styles or scripts, so the CSP is unchanged.

---

## 9. Client SEO management (admin → Clients)

### 9.1 Database migration
Supabase Dashboard → **SQL Editor** → New query → paste all of `supabase/client-seo.sql` → **Run**.
Run it after `schema.sql` (which you already have). It only adds `clients`, `client_websites`, `seo_reports`, `seo_checks`,
`seo_report_shares`, the view `seo_latest` and three functions. No existing table, record or policy changes. Safe to re-run.

Check afterwards (every `rowsecurity` must be true):

```sql
select tablename, rowsecurity from pg_tables where schemaname = 'public'
and tablename in ('clients','client_websites','seo_reports','seo_checks','seo_report_shares');
```

### 9.2 Netlify environment variables
Site configuration → Environment variables, then redeploy.

| Variable | Needed | Value |
|---|---|---|
| `SUPABASE_URL` | yes | same as in `public/js/config.js` |
| `SUPABASE_ANON_KEY` | yes | the publishable key from `public/js/config.js` (public value; don't mark it secret). **Never** the service_role key |
| `PAGESPEED_API_KEY` | for performance | Google Cloud Console → enable **PageSpeed Insights API** → Credentials → API key; restrict it to that API. Mark it secret |
| `ALLOWED_ORIGINS` | only if the admin is not on this Netlify site | e.g. `https://sudeenjain.github.io` (origin only, no path; comma separated) |

Without the PageSpeed key, performance shows as *Not available* and the score uses the other two categories.

### 9.3 Deploy
The scanner is a Netlify function, so it needs a Netlify deployment (§2): push to Git and let Netlify build
(it installs `cheerio` and `fast-xml-parser` itself). **GitHub Pages cannot run functions.** If you keep using the admin on
GitHub Pages, deploy the same repo to Netlify too, set `SCANNER_URL` in `public/js/config.js` to that Netlify origin,
set `ALLOWED_ORIGINS` as above, and push.

### 9.4 Windows PowerShell
Needs Node 20 or newer.

```powershell
cd path\to\new
npm install
npx playwright install chromium   # once, for the browser tests
npm test                          # unit + database security + browser tests
npm run build                     # writes dist\
npm run dev                       # static preview on http://localhost:3000 (no scanner)

# with the scanner, locally (http://localhost:8888/admin)
$env:SUPABASE_URL = "https://YOUR-PROJECT.supabase.co"
$env:SUPABASE_ANON_KEY = "sb_publishable_..."
$env:PAGESPEED_API_KEY = "your-key"    # optional
npx netlify-cli dev
```

### 9.5 Using it
Clients → Add client → Add website (tick **Approved for scanning**) → **Run SEO Check**. From a report: **Download PDF**, or
**Share report** (optional expiry; revoke at any time). A link is shown only when created, because only its hash is stored.

### 9.6 Scoring
Pass = 100 %, warning = 50 %, fail = 0 % of a check's weight; performance uses the Lighthouse score (mobile weighted double).
Overall = Technical 35 %, On-page 40 %, Performance 25 %, re-divided over the categories that could be measured.
*Not available* checks are excluded. A page that cannot be loaded gets no score. Dashboard "needs attention" = under 80.

### 9.7 Security and limits
- The function accepts a website **id**, not a URL. It checks your sign-in with `is_admin()` and reads the URL under RLS.
- Only the registered domain and its subdomains are scanned; redirects are re-validated; private, loopback, link-local and
  reserved addresses are refused at connection time; only ports 80/443; time and size limits apply.
- Link checking requests up to 30 internal and 15 external links. External ones may be any **public** host (status only).
- A share link shows one report (client and website names, URL, results). No contacts, notes or other records.
  Anyone who has the link can read it until it expires or you revoke it.
- The scanner reads the server's HTML and does not run JavaScript, so content added by JavaScript is not seen
  (your own **SEO health** page still checks your site's rendered pages).
- PDF text uses Latin fonts: characters such as Kannada or ₹ print as `?`. The on-screen report shows them correctly.
- One page per audit (the registered URL). The service worker never stores client data, reports or scanner responses.
