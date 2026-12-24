import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { overallScore } from '../../public/js/lib/seo-score.js';

const require = createRequire(import.meta.url);
const { safeFetch, parseUrl, isPublicAddress, inDomain } = require('../../netlify/lib/safe-fetch.js');
const { auditSite, robotsBlocks, readSitemap } = require('../../netlify/lib/audit.js');
const { pageSpeed } = require('../../netlify/lib/pagespeed.js');
const { handler } = require('../../netlify/functions/seo-scan.js');

test('private, loopback, link-local and tunnelled addresses are blocked', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'junk']) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
});
test('only plain http(s) URLs on public host names', () => {
  for (const u of ['ftp://a.com', 'file:///etc/passwd', 'http://localhost', 'http://127.0.0.1', 'http://2130706433', 'http://0x7f.1', 'http://[::1]/', 'http://a.com:22', 'http://user:pw@a.com', 'http://x.internal', 'gopher://a.com']) assert.throws(() => parseUrl(u), u);
  assert.equal(parseUrl('https://Example.com/a#b').href, 'https://example.com/a');
  assert.equal(inDomain('www.example.com', 'example.com'), true);
  assert.equal(inDomain('example.com.evil.com', 'example.com'), false);
  assert.equal(inDomain('badexample.com', 'example.com'), false);
});
test('a host that resolves to a private address is refused at connect time', async () => {
  const resolve = (h, o, cb) => cb(null, [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]);
  await assert.rejects(safeFetch('http://rebind.example.com/', { resolve }), { code: 'BLOCKED' });
});

test('redirects are revalidated; time and size limits apply (real sockets)', async () => {
  const server = http.createServer((q, s) => {
    if (q.url === '/off') { s.writeHead(302, { location: 'http://elsewhere.test/' }); return s.end(); }
    if (q.url === '/meta') { s.writeHead(302, { location: 'http://169.254.169.254/' }); return s.end(); }
    if (q.url === '/loop') { s.writeHead(301, { location: '/loop' }); return s.end(); }
    if (q.url === '/slow') return;
    if (q.url === '/bomb') { s.writeHead(200, { 'content-encoding': 'gzip' }); return s.end(zlib.gzipSync(Buffer.alloc(5e6))); }
    s.end('hello');
  }).listen(0);
  const port = server.address().port, at = (p) => `http://site.test:${port}${p}`;
  // test-only overrides: a fake resolver that points at the local server
  const o = { anyPort: true, resolve: (h, opt, cb) => cb(null, [{ address: '127.0.0.1', family: 4 }]), isAllowed: () => true, allowHost: (h) => h === 'site.test' };
  try {
    assert.equal((await safeFetch(at('/'), o)).body.toString(), 'hello');
    assert.equal((await safeFetch(at('/off'), o)).offsite, 'http://elsewhere.test/');
    await assert.rejects(safeFetch(at('/meta'), o), { code: 'BLOCKED' });
    await assert.rejects(safeFetch(at('/loop'), o), { code: 'REDIRECT_LOOP' });
    await assert.rejects(safeFetch(at('/slow'), { ...o, timeout: 200 }), { code: 'TIMEOUT' });
    const big = await safeFetch(at('/bomb'), { ...o, maxBytes: 1000 });
    assert.equal(big.body.length, 1000); assert.equal(big.truncated, true);
    await assert.rejects(safeFetch(at('/'), { ...o, isAllowed: isPublicAddress }), { code: 'BLOCKED' });
  } finally { server.closeAllConnections(); server.close(); }
});

const PAGE = `<!doctype html><html lang="en"><head><title>A reasonably descriptive page title here</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="https://example.com/">
<script type="application/ld+json">{"@type":"Organization"}</script></head><body><h1>Hello</h1><h3>Skip</h3><img src="a.png"><a href="/ok">a</a><a href="/gone">b</a></body></html>`;
const fake = (routes) => async (url) => {
  const hit = routes[url.replace(/^http:/, 'https:')];
  if (hit === undefined) return { status: 404, headers: {}, body: Buffer.alloc(0), url, chain: [] };
  return { status: 200, headers: { 'content-type': hit.startsWith('<?xml') ? 'application/xml' : hit.startsWith('<') ? 'text/html' : 'text/plain' }, body: Buffer.from(hit), url: url.replace(/^http:/, 'https:'), chain: [] };
};
const by = (r) => Object.fromEntries(r.checks.map((c) => [c.key, c]));

test('audit reports real findings from the fetched files', async () => {
  const r = by(await auditSite({ url: 'https://example.com/', domain: 'example.com' }, { fetcher: fake({
    'https://example.com/': PAGE, 'https://example.com/ok': '<p>ok</p>', 'https://example.com/robots.txt': 'User-agent: *\nDisallow: /admin\n',
    'https://example.com/sitemap.xml': '<?xml version="1.0"?><urlset><url><loc>https://example.com/</loc></url><url><loc>https://example.com/ok</loc></url></urlset>' }) }));
  assert.equal(r.title.status, 'pass');
  assert.equal(r.description.status, 'fail');
  assert.equal(r.headings.status, 'warn');
  assert.equal(r.alt.status, 'fail');
  assert.equal(r.canonical.status, 'pass');
  assert.match(r['sitemap-count'].detail, /^2 URLs/);
  assert.equal(r['links-internal'].status, 'fail');
  assert.match(r['links-internal'].detail, /\/gone \(HTTP 404\)/);
  assert.equal(r['links-external'].status, 'info');
});
test('an unreachable page gives "unavailable" checks and no overall score', async () => {
  const res = await auditSite({ url: 'https://example.com/', domain: 'example.com' }, { fetcher: async () => { throw new Error('offline'); } });
  assert.equal(by(res)['http-status'].status, 'fail');
  assert.equal(by(res).title.status, 'unavailable');
  assert.equal(overallScore(res.checks, res.loaded).overall_score, null);
});
test('robots and sitemap parsing', () => {
  assert.equal(robotsBlocks('User-agent: *\nDisallow: /', '/'), true);
  assert.equal(robotsBlocks('User-agent: *\nDisallow: /\nAllow: /$', '/'), false);
  assert.equal(robotsBlocks('User-agent: badbot\nDisallow: /', '/'), false);
  assert.ok(readSitemap('<urlset><url></urlset>').error);
});
test('scoring: weights, partial credit, unavailable excluded', () => {
  const c = (category, status, weight = 1, value) => ({ category, status, weight, value });
  const s = overallScore([c('technical', 'pass'), c('technical', 'fail'), c('technical', 'unavailable', 9), c('onpage', 'warn')], true);
  assert.deepEqual(s.category_scores, { technical: 50, onpage: 50 });
  assert.equal(s.overall_score, 50);
  assert.equal(overallScore([c('technical', 'pass'), c('onpage', 'pass'), c('performance', 'warn', 1, 0.6)], true).overall_score, 90);
});
test('PageSpeed: no key or an API error is "unavailable" and never leaks the key', async () => {
  assert.equal((await pageSpeed('https://a.com', 'mobile', { key: '' })).checks[0].status, 'unavailable');
  const r = await pageSpeed('https://a.com', 'mobile', { key: 'SECRET123', fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'bad key SECRET123' } }) }) });
  assert.equal(r.checks[0].status, 'unavailable');
  assert.ok(!JSON.stringify(r).includes('SECRET123'));
});
test('function: needs an admin token and a registered, approved website', async () => {
  process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_ANON_KEY = 'anon';
  const real = globalThis.fetch;
  let admin = false, rows = [];
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('rpc/is_admin') ? admin : rows) });
  const call = (body, auth = 'Bearer a.b.c') => handler({ httpMethod: 'POST', headers: auth ? { authorization: auth } : {}, body: JSON.stringify(body) });
  const id = '11111111-1111-1111-1111-111111111111';
  try {
    assert.equal((await call({ websiteId: id }, '')).statusCode, 401);
    assert.equal((await call({ websiteId: 'x', url: 'http://127.0.0.1' })).statusCode, 400);
    assert.equal((await call({ websiteId: id })).statusCode, 403);
    admin = true;
    assert.equal((await call({ websiteId: id })).statusCode, 404);
    rows = [{ url: 'https://example.com/', domain: 'example.com', scan_approved: false }];
    assert.equal((await call({ websiteId: id })).statusCode, 403);
    rows = [{ url: 'https://evil.com/', domain: 'example.com', scan_approved: true }];
    assert.equal((await call({ websiteId: id })).statusCode, 400);
  } finally { globalThis.fetch = real; }
});
