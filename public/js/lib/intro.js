// Opening animation: the SJ monogram is "inked" in (its outline draws itself, then fills), and the logo flies up into the header's logo spot.
// Decorative only: it never blocks the page for more than a few seconds and can be skipped (click, Esc or the Skip button).
// All dynamic values go through the CSSOM / Web Animations API, so the strict CSP (no inline styles) is respected.
const root = document.documentElement;
const NS = 'http://www.w3.org/2000/svg';
const LOGO = '/assets/brand/logo.svg';
let skipNow = null;
/** Ends the intro right away (used when the admin has switched it off). */
export function skipIntro() { if (skipNow) skipNow(true); }

async function loadGlyph() {
  const txt = await (await fetch(LOGO)).text();
  const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
  const p = doc.querySelector('path');
  return { d: p.getAttribute('d'), tf: p.getAttribute('transform') };
}

export function runIntro() {
  return new Promise((resolve) => {
    const small = matchMedia('(max-width: 767px)').matches;
    const size = small ? Math.min(innerWidth * 0.5, 190) : 240;
    const ov = document.createElement('div');
    ov.id = 'intro'; ov.setAttribute('role', 'presentation');
    ov.innerHTML = `<div class="intro-box"></div><button class="intro-skip" type="button" aria-label="Skip the intro animation">Skip</button>`;
    document.body.appendChild(ov);
    scrollTo(0, 0);
    root.classList.add('intro-live');
    const box = ov.querySelector('.intro-box');
    box.style.setProperty('--s', `${Math.round(size)}px`);
    const anims = [], timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const go = (el, kf, opt) => { const a = el.animate(kf, { fill: 'forwards', ...opt }); anims.push(a); return a; };
    let finished = false;

    const finish = (fast = false) => {
      if (finished) return; finished = true; skipNow = null;
      timers.forEach(clearTimeout); anims.forEach((a) => { try { a.cancel(); } catch (e) { /* done */ } });
      try { sessionStorage.setItem('sj_intro', '1'); } catch (e) { /* ignore */ }
      const done = () => { ov.remove(); root.classList.remove('intro-on', 'intro-live'); document.querySelector('.brand img')?.classList.add('brand-pop'); resolve(); };
      if (fast) ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = done; else done();
    };
    skipNow = finish;
    ov.addEventListener('click', () => finish(true));
    addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { removeEventListener('keydown', esc); finish(true); } });
    later(() => finish(true), 6000);                                    // safety net

    loadGlyph().then(({ d, tf }) => {
      if (finished) return;
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 512 512'); svg.setAttribute('class', 'intro-ink'); svg.setAttribute('aria-hidden', 'true');
      const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; };
      const tile = mk('rect', { x: 1, y: 1, width: 510, height: 510, rx: 112, pathLength: 1, class: 'ink-tile' });
      const glyph = mk('path', { d, transform: tf, 'fill-rule': 'evenodd', pathLength: 1, class: 'ink-glyph' });
      box.appendChild(svg);
      // 1. the tile outline draws itself, then the tile fills in
      go(tile, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 650, easing: 'cubic-bezier(.5,0,.2,1)' });
      go(tile, [{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 400, delay: 550 });
      // 2. the monogram is drawn with one continuous pen line, then inked in
      go(glyph, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1250, delay: 500, easing: 'cubic-bezier(.45,.05,.3,1)' });
      go(glyph, [{ fillOpacity: 0 }, { fillOpacity: 1 }], { duration: 450, delay: 1500 });
      go(glyph, [{ strokeOpacity: 1 }, { strokeOpacity: 0 }], { duration: 350, delay: 1700 });
      // 3. a soft shine sweeps across the finished mark
      const shine = document.createElement('div'); shine.className = 'intro-shine'; const sweep = document.createElement('div'); shine.appendChild(sweep); box.appendChild(shine);
      go(shine, [{ opacity: 1 }, { opacity: 1 }], { duration: 1, delay: 1900 });
      go(sweep, [{ transform: 'translateX(-150%) skewX(-18deg)' }, { transform: 'translateX(150%) skewX(-18deg)' }], { duration: 650, delay: 1900, easing: 'ease-in-out' });
      go(box, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 500, delay: 1950, easing: 'ease-in-out' });
      // 4. swap to the real logo image and fly it up into the header
      later(() => {
        if (finished) return;
        const fly = document.createElement('img');
        fly.className = 'intro-fly'; fly.src = LOGO; fly.alt = ''; fly.width = 512; fly.height = 512;
        box.appendChild(fly); svg.remove(); shine.remove();
        const t = document.querySelector('.site-header .brand img')?.getBoundingClientRect();
        const r = box.getBoundingClientRect();
        const tx = t && t.width ? t.left + t.width / 2 : 40, ty = t && t.width ? t.top + t.height / 2 : 32, tw = t && t.width ? t.width : 36;
        const dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2), k = tw / r.width;
        ov.classList.add('intro-leaving');
        go(ov, [{ backgroundColor: 'rgb(11 13 18 / 1)' }, { backgroundColor: 'rgb(11 13 18 / 0)' }], { duration: 600, delay: 200, easing: 'ease-in' });
        go(fly, [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px,${dy}px) scale(${k})` }], { duration: 850, easing: 'cubic-bezier(.65,0,.2,1)' }).onfinish = () => finish(false);
      }, 2600);
    }).catch(() => finish(true));
  });
}
