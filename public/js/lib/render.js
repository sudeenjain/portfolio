// HTML builders for cards and detail modals. Every dynamic value goes through esc() / safeUrl().
import { icon } from './icons.js';
import { esc, fmtDate, fmtPeriod, initials, richText, safeUrl } from './ui.js';

const img = (url, alt, { eager = false, cls = '' } = {}) => {
  const u = safeUrl(url);
  return u ? `<img class="${cls}" src="${esc(u)}" alt="${esc(alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">` : '';
};
const techChips = (list, max = 4) => {
  const l = list || [];
  const shown = l.slice(0, max).map((t) => `<li class="chip">${esc(t)}</li>`).join('');
  return l.length ? `<ul class="chips">${shown}${l.length > max ? `<li class="chip">+${l.length - max}</li>` : ''}</ul>` : '';
};
const ext = (href, label, ic = 'external') => (safeUrl(href) ? `<a href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer">${icon(ic, { size: 16 })} ${label}</a>` : '');
const hit = (id, title) => `<button class="card-hit" type="button" data-open="${esc(id)}" aria-label="Open details: ${esc(title)}"></button>`;


/** Client work vs own project, and Completed / In progress / Archived. project_type is a newer column: until the SQL is run, fall back to the category. */
export const projectKind = (p) => (p.project_type === 'client' || (!p.project_type && /client/i.test(p.category || '')) ? 'client' : 'own');
const STATUS = { completed: ['Completed', 'chip-ok'], 'in-progress': ['In progress', 'chip-wip'], archived: ['Archived', ''] };
const projectBadges = (p) => {
  const [label, cls] = STATUS[p.status] || STATUS.completed;
  const client = projectKind(p) === 'client';
  return `<span class="chip ${client ? 'chip-client' : 'chip-own'}">${client ? 'Client project' : 'Own project'}</span><span class="chip ${cls}">${label}</span>`;
};

/* ---------------- cards ---------------- */
export function projectCard(p, { eager = false } = {}) {
  const date = fmtDate(p.project_date, 'month');
  return `<article class="card reveal">
    <div class="card-media"><span class="ph" aria-hidden="true">${esc(initials(p.title))}</span>${img(p.cover_url, p.title, { eager })}</div>
    <div class="card-body">
      <div class="card-meta badges">${projectBadges(p)}</div>
      <h3>${esc(p.title)}</h3>
      <div class="card-meta sub"><span>${esc(p.category)}</span>${date ? `<span>· ${icon('calendar', { size: 13 })} ${esc(date)}</span>` : ''}</div>
      <p>${esc(p.summary)}</p>
      ${techChips(p.tech)}
      <div class="card-foot">${ext(p.live_url, 'Live')}${ext(p.github_url, 'Code', 'github')}</div>
    </div>${hit(p.slug, p.title)}</article>`;
}

export function certCard(c, { eager = false } = {}) {
  const date = fmtDate(c.issued_on, c.date_precision);
  return `<article class="card reveal">
    <div class="card-media cert"><span class="ph" aria-hidden="true">${esc(initials(c.issuer || c.title))}</span>${img(c.image_url, `${c.title} certificate`, { eager })}</div>
    <div class="card-body">
      <div class="card-meta"><span class="chip chip-accent">${esc(c.category)}</span></div>
      <h3>${esc(c.title)}</h3>
      <div class="card-meta"><span>${esc(c.issuer)}</span>${date ? `<span>· ${esc(date)}</span>` : ''}</div>
      <div class="card-foot">${ext(c.credential_url, 'Verify')}</div>
    </div>${hit(c.id, c.title)}</article>`;
}

export function badgeCard(b, { eager = false } = {}) {
  const date = fmtDate(b.issued_on, b.date_precision);
  return `<article class="card badge-card reveal">
    ${img(b.image_url, `${b.name} badge`, { eager }) || `<span class="ph" aria-hidden="true">${esc(initials(b.name))}</span>`}
    <h3>${esc(b.name)}</h3>
    <div class="card-meta"><span>${esc(b.issuer)}</span>${date ? `<span>· ${esc(date)}</span>` : ''}</div>
    ${hit(b.id, b.name)}</article>`;
}

/** Short plain-text preview for cards: the first sentence(s), at most `max` characters, cut at a word end. The full text stays in the popup. */
const excerpt = (text, max = 150) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return { short: t, more: false };
  const cut = t.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  const out = stop >= 60 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:–-]+$/, '') + '…';
  return { short: out, more: true };
};

export function experienceItem(e) {
  const period = fmtPeriod(e);
  const { short, more } = excerpt(e.description);
  return `<div class="tl-item reveal"><article class="card tl-card">
    <div>
      <p class="tl-period">${esc(period)}${e.status && e.status !== 'Completed' ? ` · ${esc(e.status)}` : ''}</p>
      <h3>${esc(e.role)}</h3>
      <div class="card-meta"><span>${esc(e.company)}</span>${e.location ? `<span>· ${esc(e.location)}</span>` : ''}</div>
      ${short ? `<p class="tl-summary">${esc(short)}</p>` : ''}
      ${techChips(e.tech, 6)}
      ${more || e.description ? '<span class="tl-more" aria-hidden="true">View details →</span>' : ''}
    </div>
    ${hit(e.id, e.role)}</article></div>`;
}

export function skeletonCards(n = 6, kind = 'project') {
  const one = kind === 'badge'
    ? '<div class="card badge-card sk"><div class="skeleton sk-badge"></div><div class="skeleton sk-line title"></div></div>'
    : `<div class="card sk"><div class="card-media ${kind === 'cert' ? 'cert' : ''} skeleton"></div><div class="card-body"><div class="skeleton sk-line title"></div><div class="skeleton sk-line w90"></div><div class="skeleton sk-line w60"></div></div></div>`;
  return one.repeat(n);
}

/* ---------------- modals ---------------- */
const links = (arr) => `<div class="modal-links">${arr.join('')}</div>`;
const btn = (href, label, ic, primary) => (safeUrl(href) ? `<a class="btn ${primary ? 'btn-primary' : 'btn-ghost'} btn-sm" href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer">${icon(ic, { size: 16 })} ${label}</a>` : '');
const row = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '');

export function projectModal(p) {
  const shots = [p.cover_url, ...(p.gallery || [])].filter(Boolean);
  const thumbs = shots.length > 1 ? `<div class="thumbs" role="group" aria-label="Project images">${shots.map((s, i) => `<button type="button" data-src="${esc(safeUrl(s))}" data-alt="${esc(p.title)} screenshot ${i + 1}" ${i === 0 ? 'aria-current="true"' : ''} aria-label="Show image ${i + 1}"><img src="${esc(safeUrl(s))}" alt="" loading="lazy"></button>`).join('')}</div>` : '';
  const date = fmtDate(p.project_date, 'month');
  return `${shots.length ? `<div class="modal-media cover"><img data-main-image src="${esc(safeUrl(shots[0]))}" alt="${esc(p.title)} screenshot 1"></div>${thumbs}` : ''}
    <div class="modal-body">
      <div class="card-meta badges">${projectBadges(p)}</div>
      <div class="card-meta sub"><span>${esc(p.category)}</span>${date ? `<span>· ${icon('calendar', { size: 14 })} ${esc(date)}</span>` : ''}</div>
      <h2>${esc(p.title)}</h2>
      <p>${esc(p.summary)}</p>
      ${p.description ? `<div class="prose">${richText(p.description)}</div>` : ''}
      ${techChips(p.tech, 99)}
      ${links([btn(p.live_url, 'Live demo', 'external', true), btn(p.github_url, 'Source code', 'github')])}
    </div>`;
}

export function certModal(c) {
  const date = fmtDate(c.issued_on, c.date_precision);
  return `<div class="modal-media">${img(c.image_url, `${c.title} certificate`, { eager: true }) || ''}</div>
    <div class="modal-body">
      <div class="card-meta"><span class="chip chip-accent">${esc(c.category)}</span></div>
      <h2>${esc(c.title)}</h2>
      ${c.description ? `<p>${esc(c.description)}</p>` : ''}
      <dl class="dl">${row('Issuer', c.issuer)}${row('Issued', date)}${row('Credential ID', c.credential_id)}</dl>
      ${links([btn(c.credential_url, 'Verify credential', 'external', true), btn(c.image_url, 'Open full image', 'image')])}
    </div>`;
}

export function badgeModal(b) {
  const date = fmtDate(b.issued_on, b.date_precision);
  const exp = b.expires_on ? `Expires ${fmtDate(b.expires_on, 'month')}` : 'No expiration';
  return `<div class="modal-media">${img(b.image_url, `${b.name} badge`, { eager: true })}</div>
    <div class="modal-body">
      <h2>${esc(b.name)}</h2>
      ${b.description ? `<p>${esc(b.description)}</p>` : ''}
      <dl class="dl">${row('Issuer', b.issuer)}${row('Issued', date)}${row('Validity', exp)}</dl>
      ${techChips(b.skills, 99)}
      ${links([btn(b.credential_url, 'View credential', 'external', true)])}
    </div>`;
}

export function experienceModal(e) {
  return `${e.image_url ? `<div class="modal-media">${img(e.image_url, `${e.role} – ${e.company}`, { eager: true })}</div>` : ''}
    <div class="modal-body">
      <div class="card-meta"><span class="chip chip-accent">${esc(e.kind)}</span><span>${esc(fmtPeriod(e))}</span></div>
      <h2>${esc(e.role)}</h2>
      <p><strong>${esc(e.company)}</strong>${e.location ? ` · ${esc(e.location)}` : ''}</p>
      ${e.description ? `<div class="prose">${richText(e.description)}</div>` : ''}
      ${techChips(e.tech, 99)}
    </div>`;
}
