#!/usr/bin/env node
// Build step (no dependencies, Node 18+): copies public/ -> dist/, stamps the real site URL into the HTML/XML/TXT files,
// and regenerates sitemap.xml + llms.txt (and the home <title>/<meta description>) from what is currently in Supabase.
//   SITE_URL  = env SITE_URL, else Netlify's URL variable, else SITE_URL in public/js/config.js
//   Supabase  = SUPABASE_URL / SUPABASE_ANON_KEY env, else public/js/config.js
// If Supabase cannot be reached the build still succeeds with the committed sitemap/llms files.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'dist');

const cfgText = fs.readFileSync(path.join(SRC, 'js/config.js'), 'utf8');
const cfg = (k) => (new RegExp(`${k}:\\s*'([^']*)'`).exec(cfgText) || [])[1] || '';
const SUPABASE_URL = process.env.SUPABASE_URL || cfg('SUPABASE_URL');
const KEY = process.env.SUPABASE_ANON_KEY || cfg('SUPABASE_ANON_KEY');
const SITE_URL = (process.env.SITE_URL || process.env.URL || cfg('SITE_URL')).replace(/\/+$/, '');
if (!/^https?:\/\//.test(SITE_URL)) {
  console.error('build-seo: no site URL. Set SITE_URL in the host environment (e.g. https://yourname.dev) or in public/js/config.js.');
  process.exit(1);
}
const BASE = new URL(SITE_URL).pathname.replace(/\/+$/, '');
const prefixBase = (u) => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') && (!BASE || (u !== BASE && !u.startsWith(BASE + '/'))) ? BASE + u : u);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
async function rest(query) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, { headers: { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}) } });
  if (!res.ok) throw new Error(`${query} -> HTTP ${res.status}`);
  return res.json();
}

function stamp(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { stamp(p); continue; }
    if (!/\.(html|xml|txt|webmanifest|json|css|js)$/.test(entry.name)) continue;
    let t = fs.readFileSync(p, 'utf8');
    let next = /\.(html|xml|txt|webmanifest|json)$/.test(entry.name) ? t.split('__SITE_URL__').join(SITE_URL) : t;
    if (BASE) {
      if (entry.name.endsWith('.html')) next = next.replace(/\b(href|src)="\/(?!\/)([^"]*)"/g, (_, a, rest) => `${a}="${prefixBase('/' + rest)}"`);
      else if (entry.name.endsWith('.css')) next = next.replace(/url\((['"]?)\/(?!\/)([^)'"]+)\1\)/g, (_, q, rest) => `url(${q}${prefixBase('/' + rest)}${q})`);
      else if (entry.name.endsWith('.webmanifest')) {
        const m = JSON.parse(next);
        for (const k of ['id', 'start_url', 'scope']) if (m[k]) m[k] = prefixBase(m[k]);
        if (Array.isArray(m.icons)) m.icons.forEach((ic) => { if (ic.src) ic.src = prefixBase(ic.src); });
        next = JSON.stringify(m, null, 2) + '\n';
      } else if (entry.name === 'robots.txt') next = next.replace(/^(Disallow:\s*)(\/(?!\/)\S*)/gm, (_, k, r) => `${k}${prefixBase(r)}`);
      else if (p.endsWith(path.join('js', 'config.js'))) next = next.replace(/BASE_PATH:\s*'[^']*'/, `BASE_PATH: '${BASE}'`);
      else if (p.endsWith(path.join('js', 'theme-init.js'))) next = next.replace(/var BASE\s*=\s*'[^']*';/, `var BASE = '${BASE}';`);
    }
    if (next !== t) fs.writeFileSync(p, next);
  }
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(SRC, OUT, { recursive: true });
  stamp(OUT);
  // Every deploy gets a new admin service-worker version, so installed copies of the admin always see "sw.js changed" and update themselves.
  const swPath = path.join(OUT, 'admin', 'sw.js');
  if (fs.existsSync(swPath)) {
    const build = (process.env.GITHUB_SHA || '').slice(0, 10) || Date.now().toString(36);
    fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = 'admin-${build}';`));
  }
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

  try {
    const [settingsRows, profileRows, ...lists] = await Promise.all([
      rest('site_settings?select=key,value'), rest('profile?select=*&id=eq.1'),
      ...['projects', 'certificates', 'badges', 'experience'].map((t) => rest(`${t}?select=updated_at&published=eq.true&order=updated_at.desc&limit=1`)),
    ]);
    const s = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
    const p = profileRows[0] || {};
    const day = (rows) => (rows[0]?.updated_at || new Date().toISOString()).slice(0, 10);
    const pages = [['/', 1.0, 'weekly', day(lists.flat().sort((a, b) => b.updated_at.localeCompare(a.updated_at)))], ['/projects/', 0.8, 'weekly', day(lists[0])], ['/experience/', 0.7, 'monthly', day(lists[3])], ['/certificates/', 0.7, 'monthly', day(lists[1])], ['/badges/', 0.6, 'monthly', day(lists[2])]];
    fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(([u, pr, cf, lm]) => `  <url><loc>${SITE_URL}${u}</loc><lastmod>${lm}</lastmod><changefreq>${cf}</changefreq><priority>${pr.toFixed(1)}</priority></url>`).join('\n')}\n</urlset>\n`);

    const resume = p.resume_url ? (p.resume_url.startsWith('/') ? SITE_URL + p.resume_url : p.resume_url) : '';
    const links = (p.socials || []).filter((x) => /^https?:/.test(x.url)).map((x) => `- [${x.label}](${x.url})`);
    fs.writeFileSync(path.join(OUT, 'llms.txt'), [`# ${p.full_name || 'Portfolio'}`, '', `> ${p.bio || s.seo_description || ''}`, '', '## Pages',
      ...pages.map(([u]) => `- [${{ '/': 'Home', '/projects/': 'Projects', '/experience/': 'Experience and internships', '/certificates/': 'Certificates', '/badges/': 'Badges' }[u]}](${SITE_URL}${u})`),
      ...(resume ? [`- [Resume (PDF)](${resume})`] : []), ...links, ''].join('\n'));

    // keep the static <title>/<meta description> of the home page in sync, for crawlers that do not run JavaScript
    const home = path.join(OUT, 'index.html');
    let html = fs.readFileSync(home, 'utf8');
    if (s.seo_title) html = html.replace(/<title>.*?<\/title>/, `<title>${esc(s.seo_title)}</title>`).replace(/(property="og:title" content=")[^"]*/, `$1${esc(s.seo_title)}`).replace(/(name="twitter:title" content=")[^"]*/, `$1${esc(s.seo_title)}`);
    if (s.seo_description) html = html.replace(/(name="description" content=")[^"]*/, `$1${esc(s.seo_description)}`).replace(/(property="og:description" content=")[^"]*/, `$1${esc(s.seo_description)}`).replace(/(name="twitter:description" content=")[^"]*/, `$1${esc(s.seo_description)}`);
    fs.writeFileSync(home, html);
    console.log(`build-seo: ${SITE_URL} - sitemap.xml, llms.txt and home meta generated from Supabase`);
  } catch (e) {
    console.warn(`build-seo: Supabase not reachable (${e.message}); using the committed sitemap.xml / llms.txt`);
  }
  console.log(`build-seo: output in ${path.relative(ROOT, OUT)}/`);
})();
