// SSRF-hardened HTTP(S) GET/HEAD. Every hop is validated: scheme, port, host, and the DNS answer itself.
// The address is checked inside the socket's own lookup, so DNS rebinding cannot swap it between check and connect.
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const zlib = require('zlib');

const blocked4 = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocked4.addSubnet(a, p, 'ipv4');
// IPv6 is allow-listed: only global unicast, minus documentation / tunnelling ranges that can embed private IPv4.
const global6 = new net.BlockList(); global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new net.BlockList();
for (const [a, p] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) blocked6.addSubnet(a, p, 'ipv6');

function isPublicAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return !blocked4.check(ip, 'ipv4');
  if (family === 6) return global6.check(ip, 'ipv6') && !blocked6.check(ip, 'ipv6');
  return false;
}

class ScanError extends Error { constructor(code, message) { super(message); this.code = code; } }

function parseUrl(raw, { anyPort = false } = {}) {
  let u;
  try { u = new URL(raw); } catch (e) { throw new ScanError('BAD_URL', 'Not a valid URL'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ScanError('BAD_URL', 'Only http and https URLs are allowed');
  if (u.username || u.password) throw new ScanError('BAD_URL', 'URLs with credentials are not allowed');
  if (u.port && !anyPort) throw new ScanError('BAD_URL', 'Only the default ports 80 and 443 are allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (net.isIP(host) || !host.includes('.') || /\.(localhost|local|internal|lan|home|arpa)$/i.test(host)) throw new ScanError('BLOCKED', 'IP addresses and internal host names are not allowed');
  u.hash = '';
  return u;
}

/** True when host is the registered domain or one of its subdomains. */
const inDomain = (host, domain) => {
  const h = host.toLowerCase().replace(/\.$/, ''), d = domain.toLowerCase().replace(/^www\./, '');
  return h === d || h.endsWith('.' + d);
};

function guardedLookup(resolve, isAllowed) {
  return (hostname, options, cb) => {
    resolve(hostname, { all: true, verbatim: true }, (err, list) => {
      if (err) return cb(err);
      if (!list.length || list.some((a) => !isAllowed(a.address))) return cb(new ScanError('BLOCKED', `${hostname} resolves to a private or reserved address`));
      if (options.all) return cb(null, list);
      return cb(null, list[0].address, list[0].family);
    });
  };
}

/** One request, no redirect following. Body is capped at maxBytes AFTER decompression. */
function once(u, { method = 'GET', timeout = 8000, maxBytes = 2e6, resolve = dns.lookup, isAllowed = isPublicAddress } = {}) {
  return new Promise((done, reject) => {
    const signal = AbortSignal.timeout(Math.max(1, timeout));
    const fail = (e) => reject(signal.aborted ? new ScanError('TIMEOUT', 'The request timed out') : e);
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      method, signal, agent: false, lookup: guardedLookup(resolve, isAllowed),
      headers: { 'user-agent': 'SJ-SEO-Audit/1.0 (+site owner requested check)', accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-encoding': 'gzip, br' },
    }, (res) => {
      const result = (body, truncated) => done({ status: res.statusCode, headers: res.headers, body, truncated });
      const redirect = res.statusCode >= 300 && res.statusCode < 400;
      if (method === 'HEAD' || redirect) { result(Buffer.alloc(0), false); return req.destroy(); }
      const enc = String(res.headers['content-encoding'] || '').toLowerCase();
      const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
      const chunks = []; let size = 0, finished = false;
      const finish = (truncated) => { if (finished) return; finished = true; result(Buffer.concat(chunks), truncated); req.destroy(); };
      stream.on('data', (c) => {
        if (finished) return;
        const room = maxBytes - size;
        chunks.push(c.length > room ? c.subarray(0, room) : c); size += c.length;
        if (size > maxBytes) finish(true);
      });
      stream.on('end', () => finish(false));
      stream.on('error', (e) => { if (!finished) fail(e); });
      res.on('error', (e) => { if (!finished) fail(e); });
    });
    req.on('error', fail);
    req.end();
  });
}

/**
 * Fetches a URL following up to 5 redirects. allowHost(hostname) limits where the request (and every redirect) may go.
 * Returns { status, headers, body, truncated, url, chain:[{url,status}], offsite? }.
 */
async function safeFetch(raw, { allowHost = () => true, maxRedirects = 5, anyPort = false, deadline = Infinity, timeout = 8000, ...opts } = {}) {
  let u = parseUrl(raw, { anyPort });
  if (!allowHost(u.hostname)) throw new ScanError('NOT_ALLOWED', 'This host is not part of the registered domain');
  const chain = [];
  for (let hop = 0; ; hop++) {
    const left = deadline - Date.now();
    if (left <= 0) throw new ScanError('TIMEOUT', 'The scan ran out of time');
    const res = await once(u, { ...opts, timeout: Math.min(timeout, left) });
    if (!(res.status >= 300 && res.status < 400 && res.headers.location)) return { ...res, url: u.href, chain };
    chain.push({ url: u.href, status: res.status });
    if (hop >= maxRedirects) throw new ScanError('REDIRECT_LOOP', `More than ${maxRedirects} redirects`);
    const next = parseUrl(new URL(res.headers.location, u).href, { anyPort });
    if (!allowHost(next.hostname)) return { ...res, url: u.href, chain, offsite: next.href };
    u = next;
  }
}

module.exports = { safeFetch, parseUrl, isPublicAddress, inDomain, ScanError };
