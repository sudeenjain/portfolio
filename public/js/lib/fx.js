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

/** Decorative chips floating around the portrait, taken from the first skills. */
export function renderOrbit(names) {
  const el = $('#orbit');
  if (el) el.innerHTML = names.slice(0, 3).map((n) => `<span>${esc(n)}</span>`).join('');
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
