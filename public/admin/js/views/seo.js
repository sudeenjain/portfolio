// SEO health: loads each public page in a hidden same-origin iframe (so the JS-rendered DOM is what gets checked),
// then scores it and lists what to fix. Also checks sitemap.xml, robots.txt and content completeness.
import { icon } from '../../../js/lib/icons.js';
import { esc } from '../../../js/lib/ui.js';
import { siteUrl, withBase } from '../../../js/config.js';
import { sb, ok } from '../supa.js';
import { fail } from '../ui.js';

const PAGES = [['/', 'Home'], ['/projects/', 'Projects'], ['/experience/', 'Experience'], ['/certificates/', 'Certificates'], ['/badges/', 'Badges']];
const W = { pass: 1, warn: 0.5, fail: 0 };

function frameDoc(path) {
  return new Promise((resolve, reject) => {
    const f = document.createElement('iframe');
    f.className = 'seo-frame'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    const t0 = Date.now();
    f.onload = () => {
      const tick = () => {
        const d = f.contentDocument;
        if (d?.documentElement.dataset.ready === '1') { setTimeout(() => resolve({ doc: d, done: () => f.remove() }), 400); return; }
        if (Date.now() - t0 > 12000) { resolve({ doc: d, done: () => f.remove(), timedOut: true }); return; }
        setTimeout(tick, 200);
      };
      tick();
    };
    f.onerror = () => reject(new Error('load failed'));
    f.src = withBase(path);
    document.body.appendChild(f);
  });
}

const len = (s, a, b, c, d) => (s.length >= a && s.length <= b ? 'pass' : s.length >= c && s.length <= d ? 'warn' : 'fail');

function checkPage(doc, path, timedOut) {
  const c = [];
  const add = (label, status, msg, fix) => c.push({ label, status, msg, fix });
  const title = doc.title.trim();
  add('Title', len(title, 30, 60, 15, 70), `${title.length} characters: “${title}”`, 'Aim for 30–60 characters with the main keyword first.');
  const desc = doc.querySelector('meta[name=description]')?.content?.trim() || '';
  add('Meta description', desc ? len(desc, 70, 160, 50, 180) : 'fail', desc ? `${desc.length} characters` : 'Missing', 'Write a 70–160 character summary (Site content → SEO for the home page).');
  const h1 = doc.querySelectorAll('h1').length;
  add('H1 heading', h1 === 1 ? 'pass' : h1 === 0 ? 'fail' : 'warn', `${h1} found`, 'Use exactly one <h1> per page.');
  const imgs = [...doc.querySelectorAll('main img')];
  const withAlt = imgs.filter((i) => i.hasAttribute('alt')).length;
  const cov = imgs.length ? withAlt / imgs.length : 1;
  add('Image alt text', cov === 1 ? 'pass' : cov >= 0.9 ? 'warn' : 'fail', `${withAlt}/${imgs.length} images have alt text`, 'Every image needs an alt attribute (decorative images: alt="").');
  const canon = doc.querySelector('link[rel=canonical]')?.href || '';
  const goodCanon = canon && !canon.includes('__SITE_URL__') && new URL(canon).pathname === withBase(path);
  add('Canonical URL', goodCanon ? 'pass' : canon ? 'warn' : 'fail', canon || 'Missing', canon.includes('__SITE_URL__') ? 'Placeholder not replaced: run the build step (node tools/build-seo.js) on deploy.' : 'Add <link rel="canonical"> pointing to this page on your domain.');
  const og = ['og:title', 'og:description', 'og:image'].filter((p) => !doc.querySelector(`meta[property="${p}"]`)?.content);
  add('Open Graph / social card', og.length ? 'warn' : 'pass', og.length ? `Missing: ${og.join(', ')}` : 'Complete', 'Add the missing Open Graph tags.');
  const ldBlocks = [...doc.querySelectorAll('script[type="application/ld+json"]')];
  let ldOk = ldBlocks.length > 0;
  try { ldBlocks.forEach((b) => JSON.parse(b.textContent)); } catch (e) { ldOk = false; }
  add('Structured data', ldOk ? 'pass' : ldBlocks.length ? 'fail' : (path === '/' ? 'fail' : 'warn'), ldOk ? `${ldBlocks.length} JSON-LD block(s)` : ldBlocks.length ? 'Invalid JSON-LD' : 'None', 'Add valid JSON-LD (Person on the home page).');
  add('Viewport & language', doc.querySelector('meta[name=viewport]') && doc.documentElement.lang ? 'pass' : 'fail', `lang="${doc.documentElement.lang}"`, 'Add <meta name="viewport"> and a lang attribute.');
  if (timedOut) add('Rendering', 'warn', 'Page did not finish loading in 12 s', 'Check the browser console on this page.');
  return c;
}

async function checkSite() {
  const c = [];
  const add = (label, status, msg, fix) => c.push({ label, status, msg, fix });
  try {
    const r = await fetch(withBase('/sitemap.xml'), { cache: 'no-store' }); const t = await r.text();
    const locs = [...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    add('sitemap.xml', r.ok && locs.length >= PAGES.length && !t.includes('__SITE_URL__') ? 'pass' : 'fail', r.ok ? `${locs.length} URLs` : `HTTP ${r.status}`, t.includes('__SITE_URL__') ? 'Placeholder not replaced: run node tools/build-seo.js on deploy.' : 'Create sitemap.xml with all public pages.');
  } catch (e) { add('sitemap.xml', 'fail', 'Not reachable', 'Create sitemap.xml.'); }
  try {
    const r = await fetch(withBase('/robots.txt'), { cache: 'no-store' }); const t = await r.text();
    const adminRule = new RegExp(`disallow:\\s*${withBase('/admin').replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}`, 'i');
    const good = r.ok && /sitemap:/i.test(t) && adminRule.test(t) && !t.includes('__SITE_URL__');
    add('robots.txt', good ? 'pass' : 'fail', r.ok ? (good ? 'Sitemap listed, /admin disallowed' : 'Incomplete') : `HTTP ${r.status}`, 'robots.txt must list the sitemap, disallow /admin and have no placeholders.');
  } catch (e) { add('robots.txt', 'fail', 'Not reachable', 'Create robots.txt.'); }
  try {
    const [p, cert] = await Promise.all([sb.from('projects').select('title,cover_url,summary,featured,project_date').eq('published', true), sb.from('certificates').select('title,image_url,featured').eq('published', true)]);
    const pr = ok(p), cr = ok(cert);
    const noCover = pr.filter((x) => !x.cover_url).length, short = pr.filter((x) => (x.summary || '').length < 50).length;
    const noDate = pr.filter((x) => !x.project_date).length;
    add('Project content', noCover || short || noDate ? 'warn' : 'pass', `${noCover} without cover image, ${short} with a very short description, ${noDate} without a date`, 'Add cover images, 50+ character descriptions and a project date (the site lists newest first by date).');
    const f = pr.filter((x) => x.featured).length, fc = cr.filter((x) => x.featured).length;
    const ff = ok(await sb.from('site_settings').select('value').eq('key', 'landing_featured_first').maybeSingle())?.value;
    if ([true, 'true'].includes(ff)) add('Landing page selection', f >= 3 && f <= 6 && fc >= 3 && fc <= 6 ? 'pass' : 'warn', `${f} featured projects, ${fc} featured certificates`, 'Feature between 3 and 6 projects and certificates.');
    else add('Landing page selection', 'pass', 'Shows the most recent projects, certificates and badges (newest first)');
  } catch (e) { add('Content checks', 'warn', e.message, ''); }
  return c;
}

const score = (checks) => Math.round((checks.reduce((s, x) => s + W[x.status], 0) / checks.length) * 100);
const cls = (n) => (n >= 90 ? '' : n >= 70 ? 'mid' : 'low');
const list = (checks) => `<ul class="check-list">${checks.map((x) => `<li><span class="${x.status}">${icon(x.status === 'pass' ? 'check' : 'alert', { size: 18 })}</span><span><strong>${esc(x.label)}</strong> – ${esc(x.msg)}${x.status !== 'pass' && x.fix ? `<br><span class="muted">Fix: ${esc(x.fix)}</span>` : ''}</span></li>`).join('')}</ul>`;

export async function viewSeo(el) {
  el.innerHTML = `<div class="view-head"><div><h1>SEO health</h1><p>Checks the live, rendered pages of your site.</p></div><div class="actions"><button class="btn btn-primary" type="button" data-run>${icon('refresh', { size: 18 })} Run check again</button></div></div><div data-out aria-busy="true">Running checks…</div>`;
  const out = el.querySelector('[data-out]');
  async function run() {
    out.setAttribute('aria-busy', 'true'); out.textContent = 'Running checks…';
    try {
      const results = [];
      for (const [path, name] of PAGES) {
        const { doc, done, timedOut } = await frameDoc(path);
        results.push({ path, name, checks: checkPage(doc, path, timedOut) }); done();
      }
      const site = await checkSite();
      const all = [...results.flatMap((r) => r.checks), ...site];
      const total = score(all);
      try { sessionStorage.setItem('sj_seo_score', String(total)); } catch (e) { /* ignore */ }
      out.setAttribute('aria-busy', 'false');
      const origin = siteUrl();
      out.innerHTML = `<div class="panel mb"><div class="panel-head"><div class="score-row"><div class="score ${cls(total)}" aria-label="Overall score ${total} out of 100">${total}</div><div><h2>Overall score</h2><p class="muted flush">${all.filter((x) => x.status !== 'pass').length} items to improve</p></div></div></div></div>
        <div class="cols two">${results.map((r) => { const s = score(r.checks); return `<section class="panel"><div class="panel-head"><h2>${esc(r.name)} <small class="muted">${esc(r.path)}</small></h2><span class="chip ${s >= 90 ? 'chip-accent' : ''}">${s}/100</span></div>${list(r.checks)}</section>`; }).join('')}
        <section class="panel"><div class="panel-head"><h2>Site-wide</h2><span class="chip">${score(site)}/100</span></div>${list(site)}</section></div>
        <section class="panel"><h2>External tools</h2><div class="actions">
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://search.google.com/search-console">${icon('external', { size: 16 })} Google Search Console</a>
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://analytics.google.com/">${icon('external', { size: 16 })} Google Analytics</a>
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(origin + '/')}">${icon('external', { size: 16 })} PageSpeed Insights</a>
          <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://search.google.com/test/rich-results?url=${encodeURIComponent(origin + '/')}">${icon('external', { size: 16 })} Rich Results Test</a></div></section>`;
    } catch (e) { fail(e, 'SEO check failed'); out.textContent = e.message; }
  }
  el.querySelector('[data-run]').onclick = run;
  await run();
}
