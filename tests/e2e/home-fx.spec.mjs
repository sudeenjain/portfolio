import { test, expect } from '@playwright/test';
import { FX_KEYS, mockSupabase } from './fixtures.mjs';

const DESKTOP = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const CLASS_OF = { fx_hero_ring: 'fx-ring', fx_hero_glare: 'fx-glare', fx_scroll_progress: 'fx-progress', fx_heading_words: 'fx-words', fx_project_stack: 'fx-stack', fx_magnetic_buttons: 'fx-magnet' };
const ALLOWED = new Set(['transform', 'opacity', 'offset', 'easing', 'composite', 'computedOffset']);

async function boot(page, { overrides, url = '/?nointro' } = {}) {
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  await mockSupabase(page, overrides);
  await page.goto(url);
  await page.waitForSelector('html[data-ready="1"]');
  await page.waitForSelector('#projects-grid .card');
}
const htmlClass = (page) => page.evaluate(() => document.documentElement.className);
const cssVar = (page, sel, name) => page.evaluate(([s, n]) => document.querySelector(s).style.getPropertyValue(n), [sel, name]);
const display = (page, sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).display, sel);
const scrollToFrac = (page, f) => page.evaluate((x) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * x), f);
async function scrollThrough(page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(40); }
  await page.waitForTimeout(400);
}

test.describe('desktop, all effects on', () => {
  test.use(DESKTOP);

  test('classes, CSP and no layout shift', async ({ page }) => {
    await boot(page);
    const cls = await htmlClass(page);
    for (const c of Object.values(CLASS_OF)) expect(cls).toContain(c);
    await scrollThrough(page);
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(await page.evaluate(() => window.__cls)).toBeLessThan(0.05);
  });

  test('hero: blob reveal runs on load, then removes itself', async ({ page }) => {
    await boot(page);
    expect(await display(page, '.portrait-ink')).toBe('block');
    const names = await page.evaluate(() => document.getAnimations().map((a) => a.animationName).filter(Boolean));
    expect(names).toEqual(expect.arrayContaining(['inkA', 'inkB']));
    await expect(page.locator('html')).toHaveClass(/fx-reveal-done/, { timeout: 5000 });
    expect(await display(page, '.portrait-ink')).toBe('none');
    await expect(page.locator('#profile-photo')).toBeVisible();
  });

  test('hero: ring + float are drawn, glare follows the pointer over the tilt', async ({ page }) => {
    await boot(page);
    expect(await display(page, '.portrait-ring')).toBe('block');
    const names = await page.evaluate(() => document.getAnimations().map((a) => a.animationName));
    expect(names).toEqual(expect.arrayContaining(['fxFloat', 'spin']));
    const box = await page.locator('.portrait').boundingBox();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 4 });
    await expect.poll(() => cssVar(page, '.portrait', '--ga')).not.toBe('');
    expect(+(await cssVar(page, '.portrait', '--ga'))).toBeGreaterThan(0.4);
    expect(parseFloat(await cssVar(page, '.portrait', '--gx'))).toBeGreaterThan(0);   // right of centre
    expect(parseFloat(await cssVar(page, '.portrait', '--gy'))).toBeLessThan(0);      // above centre
    expect(await cssVar(page, '.portrait', '--ry')).not.toBe('');                    // the existing tilt still works
    await page.mouse.move(5, 5);
    await page.locator('#hero').dispatchEvent('pointerleave');
    await expect.poll(() => cssVar(page, '.portrait', '--ga')).toBe('0');
  });

  test('scroll progress bar fills with the page', async ({ page }) => {
    await boot(page);
    expect(await display(page, '.scroll-progress')).toBe('block');
    expect(await display(page, '.site-header .progress')).toBe('none');
    await scrollToFrac(page, 0.5);
    await expect.poll(async () => +(await cssVar(page, '.scroll-progress span', '--p'))).toBeGreaterThan(0.4);
    expect(+(await cssVar(page, '.scroll-progress span', '--p'))).toBeLessThan(0.6);
    await scrollToFrac(page, 1);
    await expect.poll(async () => +(await cssVar(page, '.scroll-progress span', '--p'))).toBeGreaterThan(0.99);
  });

  test('headings reveal word by word when scrolled into view', async ({ page }) => {
    await boot(page);
    expect(await page.locator('#contact-title .wi').count()).toBeGreaterThan(1);
    expect((await page.locator('#contact-title').getAttribute('class')) ?? '').not.toContain('h-in');
    await page.locator('#contact-title').scrollIntoViewIfNeeded();
    await expect(page.locator('#contact-title')).toHaveClass(/h-in/);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('#contact-title .wi:last-child')).opacity)).toBe('1');
    expect(await page.locator('#contact-title').innerText()).toBe('Get in touch');          // the text itself is unchanged
  });

  test('projects: sticky stacked cards that deepen as they are covered', async ({ page }) => {
    await boot(page);
    expect(await page.locator('#projects-grid .stack-card').count()).toBe(6);
    expect(await page.locator('#projects-grid .loop-track').count()).toBe(0);
    expect(await page.locator('#projects-grid .stack-card').first().evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    await page.evaluate(() => scrollTo(0, document.querySelector('.stack').getBoundingClientRect().top + scrollY + 1100));
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.stack-card')];
      const stuck = parseFloat(getComputedStyle(cards[0]).top);
      return { top0: cards[0].getBoundingClientRect().top, stuck, k0: parseFloat(cards[0].style.getPropertyValue('--k')), k5: parseFloat(cards[5].style.getPropertyValue('--k')),
        scale0: new DOMMatrix(getComputedStyle(cards[0]).transform).a, transitions: cards[0].getAnimations().filter((a) => a.transitionProperty === 'transform').length };
    });
    expect(Math.abs(r.top0 - r.stuck)).toBeLessThan(2);   // card 1 is stuck below the header while later cards slide over it
    expect(r.k0).toBeGreaterThan(0.5);
    expect(r.k5).toBe(0);
    expect(r.scale0).toBeLessThan(1);
    expect(r.transitions).toBe(0);                          // per-frame depth is not smoothed by a transition
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
  });

  test('stack <-> carousel swap at the desktop breakpoint', async ({ page }) => {
    await boot(page);
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(page.locator('#projects-grid .loop-track')).toHaveCount(1);
    expect(await page.locator('#projects-grid .stack-card').count()).toBe(0);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('#projects-grid .stack-card')).toHaveCount(6);
    expect(await page.locator('#projects-grid .loop-track').count()).toBe(0);
  });

  test('primary buttons are magnetic near the pointer and settle back', async ({ page }) => {
    await boot(page);
    const btn = page.locator('.hero .btn-primary').first();
    await btn.scrollIntoViewIfNeeded();
    const b = await btn.boundingBox();
    await page.mouse.move(b.x + b.width / 2 + 30, b.y + b.height / 2 + 6, { steps: 3 });
    await expect.poll(() => btn.evaluate((e) => parseFloat(e.style.getPropertyValue('--bx')) || 0)).toBeGreaterThan(3);
    await expect.poll(() => btn.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e)).toBeGreaterThan(3);   // the CSS transition carries it there
    await page.mouse.move(b.x + b.width / 2, b.y + 600, { steps: 3 });
    await expect.poll(() => btn.evaluate((e) => parseFloat(e.style.getPropertyValue('--bx')) || 0)).toBe(0);
  });

  test('every animated property of the new effects is transform or opacity', async ({ page }) => {
    await boot(page);
    const box = await page.locator('.portrait').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
    await page.locator('#about-title').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const found = await page.evaluate(() => document.getAnimations().map((a) => {
      const t = a.effect?.target;
      const mine = t?.closest?.('.portrait-ink, .portrait-ring, .portrait-float, .portrait-glare, .wi, .scroll-progress');
      const props = a.transitionProperty ? [a.transitionProperty] : a.effect.getKeyframes().flatMap((k) => Object.keys(k));
      return mine ? { name: a.animationName || a.transitionProperty, props } : null;
    }).filter(Boolean));
    expect(found.length).toBeGreaterThan(3);
    for (const f of found) for (const p of f.props) expect(ALLOWED.has(p), `${f.name} animates ${p}`).toBe(true);
  });
});

test.describe('phone', () => {
  test.use(PHONE);

  test('keeps the carousel, no magnet or glare, still no layout shift', async ({ page }) => {
    await boot(page);
    expect(await page.locator('#projects-grid .stack-card').count()).toBe(0);
    expect(await page.locator('#projects-grid .loop-track').count()).toBe(1);
    expect(await display(page, '.portrait-glare')).toBe('none');
    expect(await display(page, '.portrait-ring')).toBe('block');            // ring + float are fine on touch
    expect(await display(page, '.scroll-progress')).toBe('block');
    await page.locator('.hero .btn-primary').first().tap();
    expect(await page.locator('.hero .btn-primary').first().evaluate((e) => e.style.getPropertyValue('--bx'))).toBe('');
    await scrollThrough(page);
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(await page.evaluate(() => window.__cls)).toBeLessThan(0.05);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);   // no horizontal overflow
  });
});

test.describe('prefers-reduced-motion', () => {
  test.use({ ...DESKTOP, reducedMotion: 'reduce' });

  test('disables every effect', async ({ page }) => {
    await boot(page);
    const cls = await htmlClass(page);
    expect(cls).not.toMatch(/fx-/);
    for (const sel of ['.portrait-ink', '.portrait-ring', '.portrait-glare', '.scroll-progress']) expect(await display(page, sel), sel).toBe('none');
    expect(await page.locator('.wi').count()).toBe(0);
    expect(await page.locator('.stack-card').count()).toBe(0);
    expect(await page.locator('#projects-grid .loop-track').count()).toBe(1);
    const names = await page.evaluate(() => document.getAnimations().map((a) => a.animationName).filter((n) => /^(ink|fxFloat)/.test(n)));
    expect(names).toEqual([]);
    const box = await page.locator('.hero .btn-primary').first().boundingBox();
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2);
    await page.waitForTimeout(150);
    expect(await page.locator('.hero .btn-primary').first().evaluate((e) => e.style.getPropertyValue('--bx'))).toBe('');
  });
});

test.describe('admin switches (site_settings)', () => {
  test.use(DESKTOP);

  for (const [key, cls] of Object.entries(CLASS_OF)) {
    test(`${key} = false turns off only that effect`, async ({ page }) => {
      await boot(page, { overrides: { [key]: 'false' } });
      const have = await htmlClass(page);
      expect(have).not.toContain(cls);
      for (const other of Object.values(CLASS_OF).filter((c) => c !== cls)) expect(have).toContain(other);
      if (key === 'fx_project_stack') expect(await page.locator('#projects-grid .loop-track').count()).toBe(1);
      if (key === 'fx_heading_words') expect(await page.locator('.wi').count()).toBe(0);
      if (key === 'fx_hero_ring') { expect(await display(page, '.portrait-ring')).toBe('none'); expect(await page.evaluate(() => document.getAnimations().some((a) => a.animationName === 'fxFloat'))).toBe(false); }
      if (key === 'fx_hero_glare') expect(await display(page, '.portrait-glare')).toBe('none');
      if (key === 'fx_scroll_progress') { expect(await display(page, '.scroll-progress')).toBe('none'); expect(await display(page, '.site-header .progress')).toBe('block'); }
    });
  }

  test('fx_hero_reveal = false removes the reveal and is remembered for the next visit', async ({ page }) => {
    await boot(page, { overrides: { fx_hero_reveal: 'false' } });
    expect(await htmlClass(page)).not.toContain('fx-reveal');
    expect(await display(page, '.portrait-ink')).toBe('none');
    expect(await page.evaluate(() => localStorage.getItem('sj_fx_off'))).toBe('reveal');
    await page.reload(); await page.waitForSelector('html[data-ready="1"]');
    expect(await htmlClass(page)).not.toContain('fx-reveal');
    expect(await page.evaluate(() => document.getAnimations().some((a) => /^ink/.test(a.animationName)))).toBe(false);
  });

  test('all seven toggles off gives the original page', async ({ page }) => {
    await boot(page, { overrides: Object.fromEntries(FX_KEYS.map((k) => [k, 'false'])) });
    expect(await htmlClass(page)).not.toMatch(/fx-/);
    expect(await page.locator('.wi, .stack-card').count()).toBe(0);
    expect(await page.locator('#projects-grid .loop-track').count()).toBe(1);
  });
});

test.describe('reveal waits for the logo intro', () => {
  test.use(DESKTOP);
  test('ink animations stay paused until the intro is gone, with no skip button and replay on refresh', async ({ page }) => {
    test.slow();
    await boot(page, { overrides: { intro_enabled: 'true' }, url: '/' }).catch(() => {});
    await page.waitForSelector('html.intro-on', { timeout: 3000 });
    expect(await page.locator('.intro-skip').count()).toBe(0);
    const state = await page.evaluate(() => document.getAnimations().filter((a) => /^ink/.test(a.animationName)).map((a) => a.playState));
    expect(state.length).toBe(2);
    expect(state.every((s) => s === 'paused')).toBe(true);
    await page.waitForSelector('html:not(.intro-on)', { timeout: 20000 });
    await expect(page.locator('html')).toHaveClass(/fx-reveal-done/, { timeout: 6000 });
    await page.reload();
    await page.waitForSelector('html.intro-on', { timeout: 3000 });
  });
});
