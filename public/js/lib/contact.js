// Contact form: honeypot + timing + local throttle on the client; hard rate limit and validation in the database.
import { insert, ApiError } from './api.js';
import { track } from './track.js';
import { $ } from './ui.js';

const KEY = 'sj_contact_sent';
const recent = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter((t) => Date.now() - t < 600000); } catch (e) { return []; } };

export function initContactForm(form) {
  if (!form) return;
  const status = $('[data-status]', form);
  const btn = $('button[type=submit]', form);
  const opened = Date.now();
  const say = (msg, ok) => { status.textContent = msg; status.dataset.state = ok ? 'ok' : 'error'; };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const f = new FormData(form);
    if (f.get('website')) { say('Thanks! Your message has been sent.', true); form.reset(); return; }            // bots fill the hidden field
    if (Date.now() - opened < 3000) { say('Please take a moment to review your message, then send it again.', false); return; }
    if (recent().length >= 3) { say('You have sent a few messages already. Please wait a few minutes or email me directly.', false); return; }

    btn.disabled = true; say('Sending…', true);
    try {
      await insert('contact_messages', {
        name: String(f.get('name')).trim(), email: String(f.get('email')).trim(),
        subject: String(f.get('subject') || '').trim(), message: String(f.get('message')).trim(),
      });
      try { localStorage.setItem(KEY, JSON.stringify([...recent(), Date.now()])); } catch (err) { /* ignore */ }
      track('contact_submit');
      form.reset();
      say('Thanks! Your message has been sent. I will reply by email.', true);
    } catch (err) {
      say(err instanceof ApiError && /too many|full/i.test(err.message)
        ? 'Too many messages from this connection. Please try again later or email me directly.'
        : 'Sorry, the message could not be sent. Please try again or email me directly.', false);
    } finally { btn.disabled = false; }
  });
}
