// Landing-page motion. Purely decorative and progressive: nothing here is needed to read or use the site.
// Dynamic values go through the CSSOM (style.setProperty), which the strict CSP allows.
import { $, $$, esc } from './ui.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const raf = (fn) => { let t = false; return (...a) => { if (t) return; t = true; requestAnimationFrame(() => { t = false; fn(...a); }); }; };

/** Hero parallax + header shadow, driven by one passive scroll listener. */
export function initScrollFx() {
  const hero = $('#hero'), header = $('#site-header'), fab = $('.fab-top');
  const timeline = $('.timeline');
  const update = raf(() => {
    const y = scrollY;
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
  update();
}

/** Mouse-follow glow on cards (event delegation, so re-rendered cards work too) and portrait tilt. */
export function initPointerFx() {
  if (!finePointer() || reduce()) return;
  document.addEventListener('pointermove', raf((e) => {
    const card = e.target.closest?.('.card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }), { passive: true });

  const hero = $('#hero'), portrait = $('.portrait');
  if (!hero || !portrait) return;
  hero.addEventListener('pointermove', raf((e) => {
    const r = portrait.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) / innerWidth, y = (e.clientY - (r.top + r.height / 2)) / innerHeight;
    portrait.style.setProperty('--ry', `${(x * 14).toFixed(2)}deg`);
    portrait.style.setProperty('--rx', `${(-y * 12).toFixed(2)}deg`);
  }), { passive: true });
  hero.addEventListener('pointerleave', () => { portrait.style.setProperty('--rx', '0deg'); portrait.style.setProperty('--ry', '0deg'); });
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
const sources = new Map();          // viewport -> { html, auto } so a resize can rebuild the loop for the new width
let lastW = innerWidth, resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (innerWidth === lastW) return; lastW = innerWidth; sources.forEach((v, el) => renderLoop(el, v.html, v)); }, 250);
});

export function renderLoop(viewport, html, { auto = true } = {}) {
  const wrap = viewport.closest('.loop');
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
