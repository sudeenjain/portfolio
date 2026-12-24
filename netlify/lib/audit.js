// Runs the technical and on-page checks for one registered website. Every result is measured; anything that could
// not be measured is reported as "unavailable", never as a pass or a fail.
const zlib = require('zlib');
const cheerio = require('cheerio');
const { XMLValidator, XMLParser } = require('fast-xml-parser');
const { safeFetch, inDomain } = require('./safe-fetch');

const clip = (s, n = 200) => { const t = String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const check = (category, key, label, weight, status, detail, fix = '') => ({ category, key, label, weight, status, detail: clip(detail, 1500), fix: status === 'pass' || status === 'info' ? '' : fix });
const lengthStatus = (n, a, b, c, d) => (n >= a && n <= b ? 'pass' : n >= c && n <= d ? 'warn' : 'fail');

/** robots.txt: longest matching rule in the "*" group wins (Allow wins ties). */
function robotsBlocks(text, pathname) {
  const groups = []; let cur = null, lastAgent = false;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') { if (!lastAgent) groups.push(cur = { agents: [], rules: [] }); cur.agents.push(val.toLowerCase()); lastAgent = true; }
    else { lastAgent = false; if (cur && val) cur.rules.push([key, val]); }
  }
  let best = null;
  for (const g of groups.filter((x) => x.agents.includes('*'))) {
    for (const [type, rule] of g.rules) {
      const re = new RegExp('^' + rule.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\$(?!$)/g, '\\$'));
      if (re.test(pathname) && (!best || rule.length > best.len || (rule.length === best.len && type === 'allow'))) best = { type, len: rule.length };
    }
  }
  return best?.type === 'disallow';
}

const sitemapText = (body) => (body[0] === 0x1f && body[1] === 0x8b ? zlib.gunzipSync(body, { maxOutputLength: 5e6 }) : body).toString('utf8');
function readSitemap(xml) {
  const valid = XMLValidator.validate(xml);
  if (valid !== true) return { error: `Invalid XML: ${valid.err.msg} (line ${valid.err.line})` };
  const doc = new XMLParser({ removeNSPrefix: true, processEntities: false }).parse(xml);
  const list = (x) => (x === undefined || x === '' ? [] : Array.isArray(x) ? x : [x]);
  if (doc.urlset !== undefined) return { type: 'urlset', locs: list(doc.urlset.url).map((e) => e.loc).filter(Boolean) };
  if (doc.sitemapindex !== undefined) return { type: 'index', locs: list(doc.sitemapindex.sitemap).map((e) => e.loc).filter(Boolean) };
  return { error: 'Valid XML, but not a sitemap (no <urlset> or <sitemapindex>)' };
}

async function pool(items, size, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

async function auditSite(site, { fetcher = safeFetch, budgetMs = 45000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const allowHost = (h) => inDomain(h, site.domain);
  const get = (url, o = {}) => fetcher(url, { allowHost, deadline, ...o });
  const checks = [];
  const add = (...a) => checks.push(check(...a));
  const T = 'technical', O = 'onpage';

  /* ---- the page itself ---- */
  let page = null, pageError = '';
  try { page = await get(site.url, { maxBytes: 2e6 }); } catch (e) { pageError = e.message; }
  const type = String(page?.headers['content-type'] || '');
  const loaded = !!page && !page.offsite && page.status >= 200 && page.status < 300 && /html/i.test(type);

  if (!page) add(T, 'http-status', 'HTTP status', 3, 'fail', `The page could not be loaded: ${pageError}`, 'Check that the site is online, DNS is correct and the certificate is valid.');
  else if (page.offsite) add(T, 'http-status', 'HTTP status', 3, 'warn', `Redirects to another domain (${page.offsite}), which was not scanned.`, 'Register the destination domain as the website if that is the real site.');
  else add(T, 'http-status', 'HTTP status', 3, loaded ? 'pass' : 'fail', `HTTP ${page.status}${/html/i.test(type) ? '' : `, content type ${type || 'unknown'}`}`, 'The page should answer 200 with HTML.');

  const final = new URL(page?.url || site.url);
  const origin = final.origin;
  const httpsUrl = `https://${final.host}/`;
  try {
    const r = final.protocol === 'https:' && page ? page : await get(httpsUrl, { method: 'HEAD' });
    const ok = new URL(r.url).protocol === 'https:' && r.status < 500;
    add(T, 'https', 'HTTPS available', 3, ok ? 'pass' : 'fail', ok ? 'HTTPS answers with a valid certificate.' : `HTTPS answered ${r.status}`, 'Install a TLS certificate and serve the site over HTTPS.');
  } catch (e) { add(T, 'https', 'HTTPS available', 3, e.code === 'TIMEOUT' ? 'unavailable' : 'fail', `HTTPS request failed: ${e.message}`, 'Install a valid TLS certificate.'); }
  try {
    const r = await get(`http://${final.host}/`, { method: 'HEAD' });
    const to = r.offsite || r.url;
    add(T, 'http-redirect', 'HTTP redirects to HTTPS', 2, to.startsWith('https:') ? 'pass' : 'fail', to.startsWith('https:') ? `http:// redirects to ${to}` : 'http:// serves content without redirecting to HTTPS.', 'Add a permanent (301) redirect from HTTP to HTTPS.');
  } catch (e) { add(T, 'http-redirect', 'HTTP redirects to HTTPS', 2, 'unavailable', `Could not test: ${e.message}`); }
  if (page) {
    const hops = page.chain.length, temp = page.chain.some((h) => h.status === 302 || h.status === 307);
    add(T, 'redirects', 'Redirect behaviour', 1, hops > 2 || temp ? 'warn' : 'pass', hops ? [...page.chain.map((h) => `${h.status} ${h.url}`), page.offsite || page.url].join(' → ') : 'No redirects on the registered URL.', 'Use a single permanent (301/308) redirect to the final URL.');
  } else add(T, 'redirects', 'Redirect behaviour', 1, 'unavailable', 'The page did not load.');

  /* ---- robots.txt ---- */
  let robots = null;
  try {
    const r = await get(`${origin}/robots.txt`, { maxBytes: 5e5 });
    if (r.status === 200 && !/text\/html/i.test(r.headers['content-type'] || '')) {
      robots = r.body.toString('utf8');
      add(T, 'robots', 'robots.txt', 2, 'pass', `Found (${robots.length} characters): ${clip(robots, 600)}`);
      const blockedPage = robotsBlocks(robots, final.pathname);
      add(T, 'robots-block', 'Page crawlable per robots.txt', 3, blockedPage ? 'fail' : 'pass', blockedPage ? `robots.txt disallows ${final.pathname} for all crawlers.` : 'The page is not disallowed.', 'Remove the Disallow rule that covers this page.');
    } else {
      add(T, 'robots', 'robots.txt', 2, r.status >= 500 ? 'fail' : 'warn', r.status === 200 ? 'The address returns an HTML page, not a robots.txt file.' : `HTTP ${r.status}`, 'Publish a plain-text /robots.txt that lists your sitemap.');
    }
  } catch (e) { add(T, 'robots', 'robots.txt', 2, 'unavailable', `Could not check: ${e.message}`); }

  /* ---- sitemap ---- */
  const listed = [...(robots || '').matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]);
  const fetchMap = async (url) => {
    const r = await get(url, { maxBytes: 5e6 });
    if (r.status !== 200) return { missing: true, error: `HTTP ${r.status} at ${url}` };
    if (r.truncated) return { error: 'Larger than the 5 MB scan limit', big: true };
    return readSitemap(sitemapText(r.body));
  };
  try {
    let url = `${origin}/sitemap.xml`, map = await fetchMap(url);
    const alt = listed.find((u) => { try { return allowHost(new URL(u).hostname) && u !== url; } catch (e) { return false; } });
    if (map.missing && alt) { url = alt; map = await fetchMap(url); }
    if (map.error) {
      add(T, 'sitemap', 'XML sitemap', 2, map.big ? 'unavailable' : 'fail', map.error, 'Publish a valid /sitemap.xml and list it in robots.txt.');
      add(T, 'sitemap-count', 'Sitemap URL count', 0, 'unavailable', 'No readable sitemap.');
    } else {
      add(T, 'sitemap', 'XML sitemap', 2, 'pass', `Valid XML at ${url}`);
      let count = map.locs.length, note = '';
      if (map.type === 'index') {
        const kids = await pool(map.locs.slice(0, 5), 5, (u) => fetchMap(String(u)).catch((e) => ({ error: e.message })));
        count = kids.reduce((n, k) => n + (k.locs?.length || 0), 0);
        note = ` in ${kids.filter((k) => k.locs).length} of ${map.locs.length} child sitemaps (at most 5 are read)`;
      }
      add(T, 'sitemap-count', 'Sitemap URL count', 1, count ? 'pass' : 'warn', `${count} URLs${note}`, 'List your indexable pages in the sitemap.');
    }
  } catch (e) { add(T, 'sitemap', 'XML sitemap', 2, 'unavailable', `Could not check: ${e.message}`); add(T, 'sitemap-count', 'Sitemap URL count', 0, 'unavailable', 'No readable sitemap.'); }

  /* ---- on-page ---- */
  const ON = [['indexing', 'Indexing directives', 3, T], ['canonical', 'Canonical URL', 2, T], ['title', 'Page title', 3], ['description', 'Meta description', 3], ['h1', 'H1 heading', 2], ['headings', 'Heading structure', 1],
    ['alt', 'Image alt attributes', 2], ['og', 'Open Graph tags', 1], ['jsonld', 'Structured data (JSON-LD)', 1], ['viewport', 'Mobile viewport', 2], ['lang', 'Language attribute', 1],
    ['links-internal', 'Broken internal links', 2], ['links-external', 'Broken external links', 1]];
  if (!loaded) {
    for (const [key, label, weight, cat] of ON) add(cat || O, key, label, weight, 'unavailable', 'The page HTML could not be loaded.');
    return { checks, loaded, finalUrl: final.href };
  }
  const $ = cheerio.load(page.body.toString('utf8'));
  const meta = (sel) => clip($(sel).first().attr('content'), 500);
  const robotsMeta = $('meta[name]').filter((i, e) => /^(robots|googlebot)$/i.test($(e).attr('name'))).map((i, e) => $(e).attr('content') || '').get().join(', ');
  const directives = [robotsMeta, page.headers['x-robots-tag']].filter(Boolean).join(', ');
  add(T, 'indexing', 'Indexing directives', 3, /\b(noindex|none)\b/i.test(directives) ? 'fail' : /nofollow/i.test(directives) ? 'warn' : 'pass', directives ? `Meta robots / X-Robots-Tag: ${directives}` : 'No restrictions: the page can be indexed.', 'Remove noindex/nofollow if this page should appear in search.');

  const canon = $('link[rel~="canonical"]').map((i, e) => $(e).attr('href')).get().filter(Boolean);
  let abs = ''; try { abs = canon[0] ? new URL(canon[0], final).href : ''; } catch (e) { /* invalid */ }
  const same = (a, b) => a.replace(/\/$/, '') === b.replace(/\/$/, '');
  add(T, 'canonical', 'Canonical URL', 2, !canon.length ? 'fail' : canon.length > 1 || !abs || !same(abs, final.href) ? 'warn' : 'pass', !canon.length ? 'Missing' : canon.length > 1 ? `${canon.length} canonical tags` : same(abs, final.href) ? abs : `Points to a different URL: ${abs || canon[0]}`, 'Add one <link rel="canonical"> with the absolute URL of this page.');

  const title = clip($('head title').first().text() || $('title').first().text(), 500);
  add(O, 'title', 'Page title', 3, lengthStatus(title.length, 30, 60, 15, 70), title ? `${title.length} characters: “${title}”` : 'Missing', 'Write a unique title of 30–60 characters with the main keyword first.');
  const desc = meta('meta[name="description" i]');
  add(O, 'description', 'Meta description', 3, desc ? lengthStatus(desc.length, 70, 160, 50, 180) : 'fail', desc ? `${desc.length} characters: “${desc}”` : 'Missing', 'Write a 70–160 character summary of the page.');
  const h1 = $('h1').map((i, e) => clip($(e).text(), 100)).get();
  add(O, 'h1', 'H1 heading', 2, h1.length === 1 && h1[0] ? 'pass' : h1.length > 1 ? 'warn' : 'fail', h1.length ? `${h1.length} found: ${h1.slice(0, 3).join(' | ')}` : 'None found in the HTML.', 'Use exactly one descriptive <h1>.');
  const levels = $('h1,h2,h3,h4,h5,h6').map((i, e) => +e.tagName[1]).get();
  const skips = levels.filter((l, i) => i && l - levels[i - 1] > 1).length;
  add(O, 'headings', 'Heading structure', 1, !levels.length || skips ? 'warn' : 'pass', levels.length ? `${levels.length} headings, ${skips} skipped level(s). Outline: ${levels.slice(0, 30).map((l) => 'H' + l).join(' ')}` : 'No headings.', 'Nest headings in order without skipping levels.');
  const imgs = $('img'), noAlt = imgs.filter((i, e) => $(e).attr('alt') === undefined);
  add(O, 'alt', 'Image alt attributes', 2, !noAlt.length ? 'pass' : noAlt.length / imgs.length <= 0.1 ? 'warn' : 'fail', `${imgs.length - noAlt.length}/${imgs.length} images have an alt attribute.${noAlt.length ? ' Missing on: ' + noAlt.slice(0, 5).map((i, e) => clip($(e).attr('src') || '(no src)', 80)).get().join(', ') : ''}`, 'Add alt text to every image (alt="" for decorative ones).');
  const ogMissing = ['og:title', 'og:description', 'og:image'].filter((p) => !meta(`meta[property="${p}"]`));
  add(O, 'og', 'Open Graph tags', 1, ogMissing.length ? (ogMissing.length === 3 ? 'fail' : 'warn') : 'pass', ogMissing.length ? `Missing: ${ogMissing.join(', ')}` : 'og:title, og:description and og:image are present.', 'Add the missing Open Graph tags for link previews.');
  const ld = $('script[type="application/ld+json"]').map((i, e) => $(e).text()).get();
  let bad = 0; const types = [];
  for (const block of ld) {
    try { const j = JSON.parse(block); for (const n of [].concat(j['@graph'] || j)) { if (n?.['@type']) types.push([].concat(n['@type']).join('/')); else bad++; } } catch (e) { bad++; }
  }
  add(O, 'jsonld', 'Structured data (JSON-LD)', 1, bad ? 'fail' : ld.length ? 'pass' : 'warn', bad ? `${bad} invalid block(s): bad JSON or no @type.` : ld.length ? `${ld.length} block(s): ${types.join(', ')} (syntax and @type only; use Google's Rich Results Test for eligibility).` : 'None found.', 'Add valid JSON-LD that describes the business or page.');
  const vp = meta('meta[name="viewport" i]');
  add(O, 'viewport', 'Mobile viewport', 2, /width\s*=\s*device-width/i.test(vp) ? 'pass' : vp ? 'warn' : 'fail', vp || 'Missing', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
  const lang = clip($('html').attr('lang'), 40);
  add(O, 'lang', 'Language attribute', 1, lang ? 'pass' : 'fail', lang ? `lang="${lang}"` : 'Missing', 'Set <html lang="…">.');

  /* ---- links: a bounded sample, status only ---- */
  let base = final;
  try { base = new URL($('base[href]').attr('href') || final.href, final); } catch (e) { /* keep */ }
  const internal = new Set(), external = new Set();
  $('a[href]').each((i, e) => {
    try {
      const u = new URL($(e).attr('href').trim(), base); u.hash = '';
      if (/^https?:$/.test(u.protocol) && u.href !== final.href) (allowHost(u.hostname) ? internal : external).add(u.href);
    } catch (err) { /* not a URL */ }
  });
  const probe = async (url, hosts) => {
    const o = { allowHost: hosts, timeout: 5000, maxBytes: 1024, deadline };
    try {
      let r = await fetcher(url, { ...o, method: 'HEAD' });
      if (r.status >= 400) r = await fetcher(url, { ...o, method: 'GET' });
      if (r.offsite) return { url, state: 'ok' };
      if ([404, 410].includes(r.status) || r.status >= 500) return { url, state: 'broken', why: `HTTP ${r.status}` };
      return { url, state: r.status >= 400 ? 'unknown' : 'ok' };     // 401/403/429 usually mean "bots not allowed"
    } catch (e) { return { url, state: e.code === 'ENOTFOUND' ? 'broken' : 'unknown', why: e.code === 'ENOTFOUND' ? 'domain not found' : e.message }; }
  };
  for (const [key, label, weight, set, limit, hosts] of [['links-internal', 'Broken internal links', 2, internal, 30, allowHost], ['links-external', 'Broken external links', 1, external, 15, () => true]]) {
    if (!set.size) { add(O, key, label, 0, 'info', 'No links of this kind in the page HTML.'); continue; }
    const res = await pool([...set].slice(0, limit), 6, (u) => probe(u, hosts));
    const broken = res.filter((x) => x.state === 'broken'), unknown = res.filter((x) => x.state === 'unknown').length;
    const tested = res.length - unknown;
    add(O, key, label, weight, broken.length ? 'fail' : tested ? 'pass' : 'unavailable', `Checked ${res.length} of ${set.size}: ${broken.length} broken, ${unknown} could not be verified.${broken.length ? ' Broken: ' + broken.slice(0, 8).map((x) => `${x.url} (${x.why})`).join('; ') : ''}`, 'Fix or remove the broken links.');
  }
  if (page.truncated) add(O, 'size', 'HTML size', 0, 'warn', 'The HTML is over 2 MB; only the first 2 MB was analysed.', 'Reduce the HTML size.');
  return { checks, loaded, finalUrl: final.href };
}

module.exports = { auditSite, robotsBlocks, readSitemap };
