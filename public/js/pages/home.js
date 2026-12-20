import { bootPage, markReady, observeReveals } from '../lib/layout.js';
import { initContactForm } from '../lib/contact.js';
import { load, pickLanding, recent, toNumber } from '../lib/data.js';
import { icon, socialIcon } from '../lib/icons.js';
import { openModal } from '../lib/modal.js';
import { addTopButton, applyFx, initDots, initFx, initMagnet, initPointerFx, initScrollFx, refreshHeadings, renderLoop, renderMarquee, renderStack, setStat, stackActive } from '../lib/fx.js';
import { badgeCard, badgeModal, certCard, certModal, experienceItem, experienceModal, projectCard, projectModal, skeletonCards } from '../lib/render.js';
import { track } from '../lib/track.js';
import { $, $$, clamp, esc, richText, safeUrl } from '../lib/ui.js';

let introMod;
// Opening animation (only when theme-init.js decided so); started before the data loads so it never waits for the network.
if (document.documentElement.classList.contains('intro-on')) import('../lib/intro.js').then((m) => { introMod = m; return m.runIntro(); }).catch(() => document.documentElement.classList.remove('intro-on'));

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { state, onChange } = await bootPage({ home: true });
applyFx(state.settings);        // per-effect admin switches (Landing page) + prefers-reduced-motion -> classes on <html>
// Admin switch (Landing page > Logo intro): remembered so the next visit skips it before first paint.
try { const off = ['false', false, 'off', '0'].includes(state.settings.intro_enabled); off ? localStorage.setItem('sj_intro_off', '1') : localStorage.removeItem('sj_intro_off'); if (off) introMod?.skipIntro(); } catch (e) { /* storage blocked */ }
const counts = {};
const data = {};
let rolesTimer;

/* ---------- text slots driven by site_settings ---------- */
function applySettings() {
  const s = state.settings;
  $$('[data-s]').forEach((el) => { const v = s[el.dataset.s]; if (v) el.textContent = v; });
  if (s.about_text) $('#about-text').innerHTML = richText(s.about_text);
  const roles = (s.hero_roles || '').split('\n').map((r) => r.trim()).filter(Boolean);
  const el = $('#role');
  clearInterval(rolesTimer);
  if (roles.length) {
    let i = 0; el.textContent = roles[0];
    if (!reduceMotion && roles.length > 1) {
      rolesTimer = setInterval(() => {
        el.classList.add('swap');
        setTimeout(() => { i = (i + 1) % roles.length; el.textContent = roles[i]; el.classList.remove('swap'); }, 350);
      }, 2800);
    }
  }
  $$('[data-viewall]').forEach((a) => { a.firstChild.textContent = (s.view_all_label || 'View all') + ' '; });
  refreshHeadings();              // the text slots above replaced the headings' words: split them again
}

/* ---------- profile slots ---------- */
function applyProfile() {
  const p = state.profile;
  if (!p) return;
  const photo = $('#profile-photo'), photoSrc = safeUrl(p.photo_url);
  if (photoSrc) photo.src = photoSrc;
  photo.alt = `Portrait of ${p.full_name}`;
  const resume = safeUrl(p.resume_url);
  $$('[data-resume]').forEach((a) => {
    a.hidden = !resume;
    if (resume) { a.href = resume; a.setAttribute('download', ''); const sp = a.querySelector('span'); if (sp) sp.textContent = state.settings.resume_label || 'Download resume'; }
  });
  $('#hero-socials').innerHTML = (p.socials || []).filter((x) => safeUrl(x.url))
    .map((x) => `<a class="icon-btn" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(x.label)}">${icon(socialIcon(x))}</a>`).join('');
  const rows = [];
  if (p.email) rows.push(['mail', `mailto:${p.email}`, p.email]);
  if (p.phone) rows.push(['phone', `tel:${p.phone.replace(/[^+\d]/g, '')}`, p.phone]);
  (p.socials || []).filter((x) => safeUrl(x.url)).forEach((x) => rows.push([socialIcon(x), safeUrl(x.url), x.label]));
  $('#contact-list').innerHTML = rows.map(([ic, href, label]) => `<li><a href="${esc(href)}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${icon(ic)} <span>${esc(label)}</span></a></li>`).join('');
  $('#facts').innerHTML = [
    p.location && ['map-pin', p.location], p.tagline && ['briefcase', p.tagline], state.settings.hero_subtitle && ['code', state.settings.hero_subtitle],
  ].filter(Boolean).map(([ic, t]) => `<li>${icon(ic)}<span>${esc(t)}</span></li>`).join('');
}

/* ---------- stats ---------- */
function renderStats() {
  const items = [['projects', 'Projects'], ['experience', 'Experience'], ['certificates', 'Certificates'], ['badges', 'Badges']];
  const box = $('#stats');
  items.filter(([k]) => counts[k] != null).forEach(([k, label]) => {
    let el = box.querySelector(`[data-k="${k}"] strong`);
    if (!el) {
      const d = document.createElement('div');
      d.className = 'stat'; d.dataset.k = k;
      d.innerHTML = `<strong></strong><span>${label}</span>`;
      box.appendChild(d);
      el = d.firstChild;
    }
    setStat(el, counts[k]);
  });
  items.forEach(([k]) => { const d = box.querySelector(`[data-k="${k}"]`); if (d) box.appendChild(d); });
}

/* ---------- sections ---------- */
const sections = {
  projects:     { slot: '#projects-grid', limit: 'landing_projects_count', pick: true, card: projectCard, modal: projectModal, id: 'slug', track: 'project_view', def: 8, loop: true },
  certificates: { slot: '#certificates-grid', limit: 'landing_certificates_count', pick: true, card: certCard, modal: certModal, wide: true, id: 'id', track: 'certificate_view', def: 6 },
  badges:       { slot: '#badges-grid', limit: 'landing_badges_count', card: badgeCard, modal: badgeModal, wide: true, id: 'id', track: 'badge_view', def: 8, loop: true },
  experience:   { slot: '#experience-grid', limit: 'landing_experience_count', card: experienceItem, modal: experienceModal, id: 'id', def: 3 },
};

function renderSection(name) {
  const cfg = sections[name], rows = data[name];
  if (!rows) return;
  counts[name] = rows.length;
  const max = clamp(toNumber(state.settings[cfg.limit], cfg.def), name === 'experience' ? 1 : 3, cfg.loop ? 12 : 6);
  const sorted = recent(name, rows);
  const featuredFirst = [true, 'true'].includes(state.settings.landing_featured_first);
  const list = cfg.pick ? pickLanding(sorted, max, featuredFirst) : sorted.slice(0, max);
  const el = $(cfg.slot);
  const html = list.map((r) => cfg.card(r, { eager: false })).join('');
  if (name === 'projects' && list.length && stackActive()) renderStack(el, html);      // desktop: sticky stacked cards
  else if (cfg.loop && list.length) renderLoop(el, html);                              // phones/tablets (or effect off): looping carousel
  else el.innerHTML = list.length ? html : '<div class="empty"><h3>Nothing here yet</h3></div>';
  $(`#${name} [data-viewall]`).hidden = rows.length <= list.length;
  observeReveals(el);
  renderStats();
}

function renderSkills(rows) {
  const groups = new Map();
  rows.forEach((s) => { if (!groups.has(s.category)) groups.set(s.category, []); groups.get(s.category).push(s.name); });
  $('#skills-grid').innerHTML = [...groups].map(([cat, names]) => `<div class="skill-group reveal"><h3>${esc(cat)}</h3><ul class="chips">${names.map((n) => `<li class="chip">${esc(n)}</li>`).join('')}</ul></div>`).join('')
    || '<div class="empty"><h3>Nothing here yet</h3></div>';
  observeReveals($('#skills-grid'));
  const names = rows.map((r) => r.name);
  renderMarquee(names);
}

/* ---------- modal opening (event delegation across all sections) ---------- */
document.addEventListener('click', (e) => {
  const hit = e.target.closest('[data-open]');
  if (!hit) return;
  const name = hit.closest('section')?.id;
  const cfg = sections[name];
  const item = data[name]?.find((r) => String(r[cfg.id]) === hit.dataset.open);
  if (!item) return;
  if (cfg.track) track(cfg.track, String(item[cfg.id]));
  openModal(cfg.modal(item), { wide: cfg.wide, label: item.title || item.name || item.role });
});
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-resume]')) track('resume_download');
  if (e.target.closest('[data-retry]')) location.reload();
});

/* ---------- boot ---------- */
$$('[data-loop-prev]').forEach((b) => { b.innerHTML = icon('arrow-right'); });
$$('[data-loop-next]').forEach((b) => { b.innerHTML = icon('arrow-right'); });
for (const [name, cfg] of Object.entries(sections)) {
  const sk = name === 'experience' ? `<div class="cards">${skeletonCards(3)}</div>` : skeletonCards(6, name === 'badges' ? 'badge' : name === 'certificates' ? 'cert' : 'project');
  if (cfg.loop) renderLoop($(cfg.slot), sk, { auto: false }); else $(cfg.slot).innerHTML = sk;
}
const settle = [];
for (const name of Object.keys(sections)) {
  settle.push(load(name, (rows) => { data[name] = rows; renderSection(name); }).catch(() => {
    $(sections[name].slot).innerHTML = '<div class="error-box" role="alert"><span>Could not load this section.</span><button class="btn btn-ghost btn-sm" type="button" data-retry>Retry</button></div>';
  }));
}
settle.push(load('skills', renderSkills).catch(() => { $('#skills-grid').innerHTML = '<div class="error-box" role="alert"><span>Could not load skills.</span></div>'; }));

applySettings(); applyProfile(); initContactForm($('#contact-form'));
onChange(() => { applyFx(state.settings); applySettings(); applyProfile(); Object.keys(sections).forEach(renderSection); });
initFx(() => state.settings, () => { if (data.projects) renderSection('projects'); });   // motion preference / desktop breakpoint changes
observeReveals();
initScrollFx(); initPointerFx(); initMagnet();
addTopButton(icon('arrow-up'));
initDots([['about', 'About'], ['skills', 'Skills'], ['projects', 'Projects'], ['experience', 'Experience'], ['certificates', 'Certificates'], ['badges', 'Badges'], ['contact', 'Contact']]);
Promise.allSettled(settle).then(markReady);
