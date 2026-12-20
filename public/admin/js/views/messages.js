import { icon } from '../../../js/lib/icons.js';
import { debounce, esc } from '../../../js/lib/ui.js';
import { sb, ok } from '../supa.js';
import { confirmDialog, fail, fmtDateTime, toast } from '../ui.js';

const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };

export async function viewMessages(el, { refreshBadge }) {
  let items = [], filter = 'all', q = '', current = null;
  el.innerHTML = `<div class="view-head"><div><h1>Messages</h1><p>Contact form submissions.</p></div>
    <div class="actions"><button class="btn btn-ghost" type="button" data-csv>${icon('download', { size: 18 })} Export CSV</button></div></div>
    <div class="toolbar-admin"><div class="search">${icon('search')}<input type="search" placeholder="Search messages…" aria-label="Search messages" data-q></div>
      <div class="seg" role="group" aria-label="Filter">${['all', 'unread', 'starred'].map((f) => `<button type="button" data-f="${f}" aria-pressed="${f === 'all'}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div></div>
    <div class="mail"><div class="mail-list" data-list aria-busy="true"></div><div class="panel mail-view" data-view><p class="muted">Select a message.</p></div></div>`;
  const list = el.querySelector('[data-list]'), view = el.querySelector('[data-view]');

  const visible = () => items.filter((m) => (filter === 'all' || (filter === 'unread' && !m.is_read) || (filter === 'starred' && m.is_starred))
    && (!q || `${m.name} ${m.email} ${m.subject} ${m.message}`.toLowerCase().includes(q)));
  const paintList = () => {
    list.setAttribute('aria-busy', 'false');
    const v = visible();
    list.innerHTML = v.length ? v.map((m) => `<button class="mail-item ${m.is_read ? '' : 'unread'}" type="button" data-id="${m.id}" aria-current="${current?.id === m.id}">
      <span class="row-title">${m.is_starred ? '★ ' : ''}${esc(m.subject || '(no subject)')}</span><span class="row-sub">${esc(m.name)} · ${esc(fmtDateTime(m.created_at))}</span></button>`).join('')
      : '<div class="empty"><h3>No messages</h3></div>';
  };
  const paintView = () => {
    if (!current) { view.innerHTML = '<p class="muted">Select a message.</p>'; return; }
    const m = current;
    const reply = `mailto:${encodeURIComponent(m.email).replace('%40', '@')}?subject=${encodeURIComponent('Re: ' + (m.subject || 'Your message'))}&body=${encodeURIComponent(`\n\n--- ${m.name} wrote on ${fmtDateTime(m.created_at)}:\n${m.message}`)}`;
    view.innerHTML = `<h2>${esc(m.subject || '(no subject)')}</h2><p class="muted">${esc(m.name)} &lt;${esc(m.email)}&gt; · ${esc(fmtDateTime(m.created_at))}</p><pre>${esc(m.message)}</pre>
      <div class="actions"><a class="btn btn-primary btn-sm" href="${esc(reply)}">${icon('reply', { size: 16 })} Reply by email</a>
      <button class="btn btn-ghost btn-sm" type="button" data-act="star">${icon('star', { size: 16 })} ${m.is_starred ? 'Unstar' : 'Star'}</button>
      <button class="btn btn-ghost btn-sm" type="button" data-act="read">${m.is_read ? 'Mark unread' : 'Mark read'}</button>
      <button class="btn btn-ghost btn-sm btn-danger" type="button" data-act="del">${icon('trash', { size: 16 })} Delete</button></div>`;
  };
  const patch = async (m, changes) => { ok(await sb.from('contact_messages').update(changes).eq('id', m.id)); Object.assign(m, changes); refreshBadge(); };

  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    current = items.find((m) => m.id === b.dataset.id);
    if (!current.is_read) { try { await patch(current, { is_read: true }); } catch (err) { fail(err); } }
    paintList(); paintView();
    if (matchMedia('(max-width: 899px)').matches) view.scrollIntoView({ behavior: 'smooth' });
  });
  view.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]'); if (!a || !current) return;
    try {
      if (a.dataset.act === 'star') await patch(current, { is_starred: !current.is_starred });
      if (a.dataset.act === 'read') await patch(current, { is_read: !current.is_read });
      if (a.dataset.act === 'del' && await confirmDialog(`Delete the message from ${current.name}?`)) {
        ok(await sb.from('contact_messages').delete().eq('id', current.id));
        items = items.filter((m) => m !== current); current = null; refreshBadge(); toast('Deleted', 'ok');
      }
      paintList(); paintView();
    } catch (err) { fail(err); }
  });
  el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; el.querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); paintList(); }));
  el.querySelector('[data-q]').addEventListener('input', debounce((e) => { q = e.target.value.trim().toLowerCase(); paintList(); }, 150));
  el.querySelector('[data-csv]').addEventListener('click', () => {
    const lines = [['Received', 'Name', 'Email', 'Subject', 'Message', 'Read', 'Starred'].map(csvCell).join(',')]
      .concat(items.map((m) => [m.created_at, m.name, m.email, m.subject, m.message, m.is_read, m.is_starred].map(csvCell).join(',')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `messages-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  });
  try { items = ok(await sb.from('contact_messages').select('*').order('created_at', { ascending: false })); paintList(); }
  catch (e) { list.innerHTML = `<div class="error-box" role="alert">${esc(e.message)}</div>`; }
}
