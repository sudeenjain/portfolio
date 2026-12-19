// Optional e-mail notification for new contact messages.
// Trigger: Supabase Database Webhook (table contact_messages, event INSERT) -> POST to
//   https://<your-site>/.netlify/functions/notify-message   with header  x-webhook-secret: <WEBHOOK_SECRET>
// Environment variables (Netlify -> Site settings -> Environment): WEBHOOK_SECRET, RESEND_API_KEY, NOTIFY_TO, NOTIFY_FROM
// Sends through Resend (https://resend.com). Nothing here ever runs in the browser.
const crypto = require('crypto');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

exports.handler = async (event) => {
  const { WEBHOOK_SECRET, RESEND_API_KEY, NOTIFY_TO, NOTIFY_FROM } = process.env;
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method not allowed' };
  if (!WEBHOOK_SECRET || !same(event.headers['x-webhook-secret'] || '', WEBHOOK_SECRET)) return { statusCode: 401, body: 'Unauthorized' };
  if (!RESEND_API_KEY || !NOTIFY_TO) return { statusCode: 500, body: 'Notification is not configured' };

  let m;
  try { m = JSON.parse(event.body).record; } catch (e) { return { statusCode: 400, body: 'Bad payload' }; }
  if (!m || !m.email) return { statusCode: 400, body: 'No record' };

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: NOTIFY_FROM || 'Portfolio <onboarding@resend.dev>', to: [NOTIFY_TO], reply_to: m.email,
      subject: `New portfolio message: ${String(m.subject || 'no subject').slice(0, 120).replace(/[\r\n]+/g, ' ')}`,
      html: `<p><strong>${esc(m.name)}</strong> &lt;${esc(m.email)}&gt;</p><p style="white-space:pre-wrap">${esc(m.message)}</p>`,
    }),
  });
  return { statusCode: res.ok ? 200 : 502, body: res.ok ? 'sent' : 'mail provider error' };
};
