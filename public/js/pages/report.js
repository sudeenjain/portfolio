// Public view of ONE shared report. The token sits after "#", so it is never sent to the web server or in a Referer.
// The only call is the get_shared_report RPC with the public key; no sign-in, no table access.
import { CONFIG } from '../config.js';
import { reportHtml } from '../lib/report-view.js';
import { downloadPdf } from '../lib/report-pdf.js';

const out = document.getElementById('out'), pdf = document.getElementById('pdf'), brand = document.getElementById('brand');
const message = (t) => { out.textContent = t; pdf.hidden = true; brand.textContent = ''; };

async function load() {
  const token = location.hash.slice(1);
  const invalid = 'This report link is not valid. It may have expired or been switched off. Ask the sender for a new link.';
  if (!/^[0-9a-f]{64}$/.test(token)) return message(invalid);
  try {
    const key = CONFIG.SUPABASE_ANON_KEY;
    const res = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/get_shared_report`, { method: 'POST', cache: 'no-store',
      headers: { apikey: key, 'content-type': 'application/json', ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ p_token: token }) });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!data) return message(invalid);
    brand.textContent = data.brand?.name ? `Prepared by ${data.brand.name}` : '';
    out.innerHTML = reportHtml(data.report, data.checks);
    out.removeAttribute('role');
    pdf.hidden = false;
    pdf.onclick = async () => { pdf.disabled = true; try { await downloadPdf(data.report, data.checks, data.brand || {}); } catch (e) { alert(e.message); } finally { pdf.disabled = false; } };
  } catch (e) { message('The report could not be loaded. Check your connection and reload the page.'); }
}
addEventListener('hashchange', load);
load();
