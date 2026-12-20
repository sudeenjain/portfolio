// Tiny static server for the e2e tests: serves ./public and sends the SAME Content-Security-Policy as production (_headers, "/*" block),
// so any inline style/script the effects might introduce is blocked here exactly as it would be live.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tables } from './fixtures.mjs';

// ROOT / PORT let the same server run another checkout (used to compare Lighthouse scores against the original code).
// MOCK=1 also answers /mock/rest/v1/<table> with the fixtures and points js/config.js at it, for tools such as Lighthouse
// that cannot intercept requests (same origin, so the production CSP is untouched).
const root = process.env.ROOT || join(fileURLToPath(new URL('../../public', import.meta.url)));
const port = +(process.env.PORT || 4173);
const mock = process.env.MOCK === '1';
const data = tables();
const headers = await readFile(join(root, '_headers'), 'utf8');
const csp = /^\s*Content-Security-Policy:\s*(.+)$/m.exec(headers.split(/\n\/assets/)[0])[1].trim();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf' };

createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (mock && path.startsWith('/mock/rest/v1/')) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify(data[path.split('/').pop()] ?? []));
  }
  if (mock && path === '/js/config.js') {
    res.writeHead(200, { 'Content-Type': types['.js'], 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' });
    return res.end(`export const CONFIG = { SUPABASE_URL: 'http://localhost:${port}/mock', SUPABASE_ANON_KEY: 'sb_publishable_test', SITE_URL: '' };\nexport const siteUrl = () => window.location.origin;\n`);
  }
  let file = join(root, path);
  try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html'); } catch { /* fall through to 404 */ }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log(`e2e server on :${port}`));
