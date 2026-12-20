// Landing-page motion. Purely decorative and progressive: nothing here is needed to read or use the site.
// Dynamic values go through the CSSOM (style.setProperty), which the strict CSP allows.
import { $, $$, esc } from './ui.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const raf = (fn) => { let t = false; return (...a) => { if (t) return; t = true; requestAnimationFrame(() => { t = false; fn(...a); }); }; };
const DESKTOP = '(min-width: 1024px)';

/* ---------------------------------------------------------------------------
   Effect switches. Each landing-page effect has a toggle row in site_settings (Admin > Site content > Landing page).
   applyFx() turns the toggles into classes on <html> (fx-ring, fx-glare, ...); the CSS only draws an effect under its class,
   and the code below checks `flags` at event time, so one switch (or prefers-reduced-motion) disables an effect completely.
   --------------------------------------------------------------------------- */
const FX_KEYS = { reveal: 'fx_hero_reveal', ring: 'fx_hero_ring', glare: 'fx_hero_glare', progress: 'fx_scroll_progress', words: 'fx_heading_words', stack: 'fx_project_stack', magnet: 'fx_magnetic_buttons' };
const isOff = (v) => ['false', false, 'off', '0'].includes(v);
const flags = { reveal: false, ring: false, glare: false, progress: false, words: false, stack: false, magnet: false };
let refreshScroll = () => {};
let resetMagnet = () => {};

export function applyFx(settings = {}) {
  const root = document.documentElement, still = reduce();
  for (const [k, key] of Object.entries(FX_KEYS)) {
    flags[k] = !still && !isOff(settings[key]);
    if (k !== 'reveal') root.classList.toggle(`fx-${k}`, flags[k]);
  }
  // The reveal starts from CSS on first paint (theme-init.js adds fx-reveal), so an admin "off" is remembered for the next visit.
  if (!flags.reveal) root.classList.remove('fx-reveal');
  try { isOff(settings.fx_hero_reveal) ? localStorage.setItem('sj_fx_off', 'reveal') : localStorage.removeItem('sj_fx_off'); } catch (e) { /* storage blocked */ }
  if (!flags.magnet) resetMagnet();
  refreshHeadings();
  refreshScroll();
}

/** Re-applies the switches when the visitor's motion preference changes, and swaps stack <-> carousel at the desktop breakpoint. */
export function initFx(getSettings, onModeChange) {
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { applyFx(getSettings()); onModeChange(); });
  matchMedia(DESKTOP).addEventListener('change', onModeChange);
  const ink = $('.portrait-ink');                                   // the reveal layers are removed once the animation has finished
  ink?.addEventListener('animationend', (e) => { if (e.animationName === 'inkB') document.documentElement.classList.add('fx-reveal-done'); });
}

/** True when the projects should be drawn as sticky stacked cards (desktop only; phones and tablets keep the carousel). */
export const stackActive = () => flags.stack && matchMedia(DESKTOP).matches;

/** Hero parallax + header shadow + scroll-progress bar, driven by one passive scroll listener (coalesced to one write per frame). */
export function initScrollFx() {
  const hero = $('#hero'), header = $('#site-header'), fab = $('.fab-top');
  const timeline = $('.timeline'), bar = $('.scroll-progress span');
  const update = raf(() => {
    const y = scrollY;
    if (flags.progress && bar) {
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty('--p', (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0).toFixed(4));
    }
    header?.classList.toggle('scrolled', y > 8);
    fab?.classList.toggle('show', y > innerHeight * 0.9);
    if (hero && !reduce() && y < innerHeight * 1.3) hero.style.setProperty('--sy', String(Math.round(y)));
    if (timeline) {
      const r = timeline.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.65 - r.top) / Math.max(1, r.height)));
      timeline.style.setProperty('--p', p.toFixed(3));
    }
  });
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  refreshScroll = update;
  update();
}

/** Mouse-follow glow on cards (event delegation, so re-rendered cards work too), portrait tilt and the portrait glare. */
export function initPointerFx() {
  if (!finePointer()) return;
  document.addEventListener('pointermove', raf((e) => {
    if (reduce()) return;
    const card = e.target.closest?.('.card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }), { passive: true });

  const hero = $('#hero'), portrait = $('.portrait');
  if (!hero || !portrait) return;
  hero.addEventListener('pointermove', raf((e) => {
    if (reduce()) return;
    const r = portrait.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) / innerWidth, y = (e.clientY - (r.top + r.height / 2)) / innerHeight;
    portrait.style.setProperty('--ry', `${(x * 14).toFixed(2)}deg`);
    portrait.style.setProperty('--rx', `${(-y * 12).toFixed(2)}deg`);
    if (flags.glare && r.width) {                                   // glare: a soft highlight that follows the pointer over the photo
      const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
      portrait.style.setProperty('--gx', `${(px * r.width).toFixed(1)}px`);
      portrait.style.setProperty('--gy', `${(py * r.height).toFixed(1)}px`);
      portrait.style.setProperty('--ga', Math.max(0, Math.min(1, 1.25 - Math.hypot(px, py) * 1.1)).toFixed(2));
    }
  }), { passive: true });
  hero.addEventListener('pointerleave', () => { ['--rx', '--ry'].forEach((k) => portrait.style.setProperty(k, '0deg')); portrait.style.setProperty('--ga', '0'); });
}

/** Primary buttons lean toward the pointer (desktop with a mouse only). Offsets are written as CSS variables; the CSS moves the button with a transform. */
export function initMagnet() {
  const mq = matchMedia(`(hover: hover) and (pointer: fine) and ${DESKTOP}`);
  const offset = new WeakMap();
  let last = null;
  const set = (b, x, y) => { offset.set(b, { x, y }); b.style.setProperty('--bx', `${x.toFixed(1)}px`); b.style.setProperty('--by', `${y.toFixed(1)}px`); };
  resetMagnet = () => { $$('.btn-primary').forEach((b) => { if (offset.get(b)?.x || offset.get(b)?.y) set(b, 0, 0); }); };
  const update = raf(() => {
    if (!last) return;
    if (!flags.magnet || !mq.matches || reduce()) { resetMagnet(); return; }
    $$('.btn-primary').forEach((b) => {
      if (!b.offsetParent) return;
      const o = offset.get(b) || { x: 0, y: 0 }, r = b.getBoundingClientRect();
      const dx = last.x - (r.left + r.width / 2 - o.x), dy = last.y - (r.top + r.height / 2 - o.y);   // measured from the button's resting centre
      const near = Math.abs(dx) < r.width / 2 + 70 && Math.abs(dy) < r.height / 2 + 70;
      const x = near ? Math.max(-16, Math.min(16, dx * 0.32)) : 0, y = near ? Math.max(-10, Math.min(10, dy * 0.45)) : 0;
      if (Math.abs(x - o.x) > 0.4 || Math.abs(y - o.y) > 0.4) set(b, x, y);
    });
  });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !flags.magnet || !mq.matches) return;
    last = { x: e.clientX, y: e.clientY }; update();
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { last = null; resetMagnet(); });
  addEventListener('blur', () => { last = null; resetMagnet(); });
}

/* ---------- word-by-word heading reveals ---------- */
let wordIO;
/** Splits every section heading into word spans (re-run after the text is replaced by site settings) and reveals them as the heading scrolls into view. */
export function refreshHeadings() {
  $$('main h2').forEach((h) => {
    const split = !!h.querySelector('.wi');
    if (!flags.words) { if (split) h.textContent = h.textContent; h.classList.remove('h-in'); wordIO?.unobserve(h); return; }
    if (split) return;
    const words = h.textContent.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    h.textContent = '';
    words.forEach((w, i) => {
      const sp = document.createElement('span');
      sp.className = 'wi'; sp.textContent = w; sp.style.setProperty('--i', String(Math.min(i, 8)));
      h.append(sp, i < words.length - 1 ? ' ' : '');
    });
    if (!('IntersectionObserver' in window)) { h.classList.add('h-in'); return; }
    if (h.classList.contains('h-in')) return;                       // already revealed once: a text refresh must not hide it again
    wordIO ||= new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('h-in'); wordIO.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.2 });
    wordIO.observe(h);
  });
}

/** Two opposite-direction skill tickers. Content is duplicated for a seamless loop (the copy is aria-hidden). */
export function renderMarquee(names) {
  const el = $('#marquee');
  if (!el) return;
  const list = [...new Set(names)];
  if (list.length < 4) { el.hidden = true; return; }
  el.hidden = false;
  const half = Math.ceil(list.length / 2);
  const rows = [list.slice(0, half), list.slice(half)];
  el.innerHTML = rows.map((row, i) => {
    const once = row.map((n) => `<span>${esc(n)}</span>`).join('');
    const reps = Math.max(1, Math.ceil(12 / row.length));      // enough width to cover wide screens
    const group = once.repeat(reps);
    return `<div class="marquee-track${i ? ' rev' : ''}">${group}${group}</div>`;
  }).join('');
}

/** Animated number. Re-renders (data refresh) just update the text instead of replaying the animation. */
const counted = new WeakSet();
const pending = new Set();
let countObserver;
// If a fast jump scrolls past a counter without it ever intersecting, show its final value.
const flushPast = raf(() => {
  pending.forEach((el) => { if (el.getBoundingClientRect().bottom < 0) { pending.delete(el); countObserver?.unobserve(el); counted.add(el); el.textContent = el.dataset.value; } });
});
export function setStat(el, value) {
  el.dataset.value = String(value);
  if (counted.has(el)) { el.textContent = String(value); return; }
  if (reduce() || !('IntersectionObserver' in window)) { counted.add(el); el.textContent = String(value); return; }
  if (!el.textContent) el.textContent = '0';
  countObserver ||= new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      countObserver.unobserve(en.target); pending.delete(en.target);
      const t = en.target, to = +t.dataset.value || 0, start = performance.now(), dur = 1100;
      counted.add(t);
      const tick = (now) => {
        const k = Math.min(1, (now - start) / dur);
        t.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(tick); else t.textContent = String(+t.dataset.value);
      };
      requestAnimationFrame(tick);
    });
  }, { threshold: 0.3 });
  pending.add(el);
  if (pending.size === 1) addEventListener('scroll', flushPast, { passive: true });
  countObserver.observe(el);
}

/** Right-edge dots mirroring the section list (decorative duplicate of the header nav, so hidden from AT). */
export function initDots(sections) {
  if (!('IntersectionObserver' in window)) return;
  const nav = document.createElement('nav');
  nav.className = 'dots'; nav.setAttribute('aria-hidden', 'true');
  nav.innerHTML = sections.map(([id, label]) => `<a href="#${id}" tabindex="-1"><span>${esc(label)}</span></a>`).join('');
  document.body.appendChild(nav);
  const links = new Map($$('a', nav).map((a) => [a.getAttribute('href').slice(1), a]));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      links.forEach((a) => a.classList.remove('on'));
      links.get(en.target.id)?.classList.add('on');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
}

/** Floating "back to top" button. */
export function addTopButton(iconHtml) {
  const a = document.createElement('a');
  a.className = 'icon-btn fab-top'; a.href = '#top'; a.setAttribute('aria-label', 'Back to top'); a.innerHTML = iconHtml;
  document.body.appendChild(a);
}

/* ---------------------------------------------------------------------------
   Looping carousel (projects, badges): auto-scrolls slowly, pauses on hover/touch/focus, can be swiped,
   dragged with the wheel or moved with the arrow buttons. Layout is [clone set][real set][clone set];
   when the view gets near either end it is silently moved by one set, so the loop never ends.
   --------------------------------------------------------------------------- */
const loops = new WeakMap();
const stacks = new WeakMap();
const sources = new Map();          // viewport -> { html, auto } so a resize can rebuild the loop for the new width
let lastW = innerWidth, resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (innerWidth === lastW) return; lastW = innerWidth; sources.forEach((v, el) => renderLoop(el, v.html, v)); }, 250);
});

export function renderLoop(viewport, html, { auto = true } = {}) {
  const wrap = viewport.closest('.loop');
  stacks.get(viewport)?.stop(); stacks.delete(viewport); wrap?.classList.remove('loop-stack');
  sources.set(viewport, { html, auto });
  loops.get(viewport)?.stop();
  viewport.innerHTML = `<div class="loop-track">${html.replaceAll(' reveal"', '"')}</div>`;
  wrap?.classList.remove('loop-static');
  if (!auto) { wrap?.classList.add('loop-static'); return; }
  const ctl = setupLoop(viewport, wrap);
  loops.set(viewport, ctl);
}

function setupLoop(el, wrap) {
  const track = el.firstElementChild;
  const real = [...track.children];
  const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
  const period = () => track.scrollWidth + gap;
  const cw = () => el.clientWidth;
  const P = period();
  if (!real.length || P < cw() * 1.05 + gap) { wrap?.classList.add('loop-static'); return { stop() {} }; }

  const clone = (c) => { const k = c.cloneNode(true); k.setAttribute('aria-hidden', 'true'); k.querySelectorAll('a,button').forEach((x) => { x.tabIndex = -1; }); return k; };
  track.prepend(...real.map(clone));
  track.append(...real.map(clone));
  const max = () => track.scrollWidth - cw();
  let pos = P, written = P, hold = 0, hovering = false, visible = false, raf = 0, last = 0, stopped = false;
  el.scrollLeft = P;
  const hasRealtime = !reduce();
  const pause = (ms = 2500) => { hold = performance.now() + ms; };

  const recentre = () => {
    const sl = el.scrollLeft;
    if (sl < cw() * 0.5) { el.scrollLeft = sl + P; pos = el.scrollLeft; written = pos; }
    else if (sl > max() - cw() * 0.5) { el.scrollLeft = sl - P; pos = el.scrollLeft; written = pos; }
  };
  const onScroll = () => {
    if (Math.abs(el.scrollLeft - written) > 2) { pos = el.scrollLeft; written = pos; pause(); }   // the user moved it
    recentre();
  };
  const tick = (now) => {
    raf = 0;
    if (stopped || !visible || document.hidden) return;
    const dt = Math.min(64, now - (last || now)); last = now;
    if (!hovering && now > hold && hasRealtime) {
      pos += (matchMedia('(max-width: 767px)').matches ? 30 : 38) * dt / 1000;
      el.scrollLeft = pos; written = el.scrollLeft;
      if (Math.abs(written - pos) > 3) pos = written;
      recentre();
    }
    raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!raf && !stopped) { last = 0; raf = requestAnimationFrame(tick); } };

  const on = (t, e, f, o) => { t.addEventListener(e, f, o); offs.push(() => t.removeEventListener(e, f, o)); };
  const offs = [];
  on(el, 'scroll', onScroll, { passive: true });
  on(el, 'pointerenter', (e) => { if (e.pointerType === 'mouse') hovering = true; });
  on(el, 'pointerleave', () => { hovering = false; pause(800); });
  on(el, 'pointerdown', () => pause(5000), { passive: true });
  on(el, 'touchstart', () => pause(5000), { passive: true });
  on(el, 'wheel', () => pause(3000), { passive: true });
  on(el, 'focusin', () => { hovering = true; });
  on(el, 'focusout', () => { hovering = false; pause(1500); });
  on(document, 'visibilitychange', kick);
  const step = () => (real[0].getBoundingClientRect().width + gap);
  const go = (dir) => () => { pause(5000); el.scrollBy({ left: dir * step(), behavior: reduce() ? 'auto' : 'smooth' }); };
  const prev = wrap?.querySelector('[data-loop-prev]'), next = wrap?.querySelector('[data-loop-next]');
  if (prev) on(prev, 'click', go(-1));
  if (next) on(next, 'click', go(1));
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); });
  io.observe(el);
  return { stop() { stopped = true; cancelAnimationFrame(raf); offs.forEach((f) => f()); io.disconnect(); } };
}

/* ---------------------------------------------------------------------------
   Sticky stacked cards (projects, desktop). The cards are position: sticky (pure CSS, see home.css); this only adds the depth:
   a card that is being covered by the next ones scales down and dims a little. An IntersectionObserver switches the (passive,
   frame-coalesced) scroll listener on only while the stack is on screen. Only --k is written; the CSS turns it into transform/opacity.
   --------------------------------------------------------------------------- */
export function renderStack(viewport, html) {
  const wrap = viewport.closest('.loop');
  loops.get(viewport)?.stop(); loops.delete(viewport); sources.delete(viewport);   // no carousel (and no resize rebuild) for this viewport
  stacks.get(viewport)?.stop();
  wrap?.classList.remove('loop-static'); wrap?.classList.add('loop-stack');
  viewport.innerHTML = `<div class="stack">${html.replaceAll(' reveal"', '"')}</div>`;
  const cards = [...viewport.firstElementChild.children];
  cards.forEach((c, i) => { c.classList.add('stack-card'); c.style.setProperty('--i', String(Math.min(i, 6))); });
  stacks.set(viewport, trackStack(viewport, cards));
}

function trackStack(viewport, cards) {
  if (cards.length < 2) return { stop() {} };
  let tops = [], visible = false;
  const last = new Array(cards.length).fill(-1);
  const measure = () => { tops = cards.map((c) => parseFloat(getComputedStyle(c).top) || 0); };
  const update = raf(() => {
    if (!tops.length) measure();
    // k[j] = how far card j has travelled over the card below it (0 = not yet touching, 1 = fully on top of it)
    const k = cards.map((c, j) => (j === 0 ? 0 : Math.min(1, Math.max(0, 1 - (c.getBoundingClientRect().top - tops[j]) / Math.max(1, cards[j - 1].offsetHeight * 0.85)))));
    let covered = 0;                                                 // cards that already cover card i, counted fractionally from the top of the stack down
    for (let i = cards.length - 1; i >= 0; i--) {
      if (i < cards.length - 1) covered += k[i + 1];
      const v = Math.min(covered, 4).toFixed(2);
      if (+v !== last[i]) { last[i] = +v; cards[i].style.setProperty('--k', v); }
    }
  });
  const onResize = () => { measure(); update(); };
  const io = new IntersectionObserver((es) => {
    const v = es[0].isIntersecting;
    if (v === visible) return;
    visible = v;
    if (v) { measure(); addEventListener('scroll', update, { passive: true }); update(); } else removeEventListener('scroll', update);
  }, { rootMargin: '300px 0px' });
  io.observe(viewport);
  addEventListener('resize', onResize);
  return { stop() { io.disconnect(); removeEventListener('scroll', update); removeEventListener('resize', onResize); } };
}
