/**
 * MOBILE ENHANCEMENTS
 * Tailored interactions for mobile touch devices.
 *
 * The open/close toggle itself lives in ../js/scripts.js. This file only adds the
 * pieces it lacks: closing on link tap, Escape, rotation/resize, and aria state.
 */
document.addEventListener('DOMContentLoaded', () => {
    const MENU_BREAKPOINT = 992;
    let wired = false;

    function wire() {
        const hamburger = document.getElementById('hamburgerBtn');
        const menu = document.getElementById('navLinksContainer');
        if (wired || !hamburger || !menu) return false;
        wired = true;

        hamburger.setAttribute('aria-controls', 'navLinksContainer');
        hamburger.setAttribute('aria-expanded', 'false');

        function closeMenu(returnFocus) {
            menu.classList.remove('active');
            hamburger.classList.remove('active');
            document.body.style.overflow = '';
            if (returnFocus) hamburger.focus();
        }

        // keep aria-expanded in step with whatever scripts.js does
        new MutationObserver(() => {
            const open = menu.classList.contains('active');
            hamburger.setAttribute('aria-expanded', open ? 'true' : 'false');
            document.documentElement.classList.toggle('lp-menu-open', open);
        }).observe(menu, { attributes: true, attributeFilter: ['class'] });

        // auto-close when tapping any section link
        menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => closeMenu(false)));

        // Escape closes the menu
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && menu.classList.contains('active')) closeMenu(true);
        });

        // rotating the phone / resizing to desktop width must not leave the page scroll-locked
        window.addEventListener('resize', () => {
            if (window.innerWidth > MENU_BREAKPOINT && menu.classList.contains('active')) closeMenu(false);
        });
        return true;
    }

    // the nav is rendered asynchronously by ../js/portfolio-renderer.js
    if (!wire()) {
        const poll = setInterval(() => { if (wire()) clearInterval(poll); }, 150);
        setTimeout(() => clearInterval(poll), 8000);
    }
});


/**
 * SMOOTH SCROLLING (Lenis)
 * Wheel / trackpad / keyboard / anchor-link scrolling is eased. Real touch scrolling stays native
 * (syncTouch:false) because the phone's own momentum scrolling is already smooth and hijacking it
 * feels heavy. Set syncTouch to true below if you want Lenis to smooth touch drags as well.
 */
(function () {
    const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof Lenis === 'undefined') return;

    const HEADER_OFFSET = 80; // matches scroll-padding-top in mobile.css
    const lenis = new Lenis({
        lerp: 0.1,
        smoothWheel: true,
        syncTouch: false,
        // chat widget and lightbox keep their own inner scrolling
        prevent: node => !!(node.closest && node.closest('[id^="sj-chat"], .cert-lightbox, [data-lenis-prevent]'))
    });
    window.__lenis = lenis;
    requestAnimationFrame(function raf(time) { lenis.raf(time); requestAnimationFrame(raf); });

    // pause while the menu, a project modal or the certificate lightbox locks page scroll
    const root = document.documentElement;
    function syncLock() {
        const locked = root.classList.contains('lp-menu-open') ||
            root.classList.contains('pj-modal-open') ||
            !!document.querySelector('.cert-lightbox.active');
        if (locked) lenis.stop(); else lenis.start();
    }
    new MutationObserver(syncLock).observe(root, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('DOMContentLoaded', () => {
        const lb = document.querySelector('.cert-lightbox');
        if (lb) new MutationObserver(syncLock).observe(lb, { attributes: true, attributeFilter: ['class'] });
    });

    // in-page links (#about, #projects ...) glide with the same easing
    document.addEventListener('click', e => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.target.closest && e.target.closest('a[href^="#"]');
        if (!a || a.closest('.cert-lightbox')) return;
        const id = (a.getAttribute('href') || '').slice(1);
        const el = id && document.getElementById(id);
        if (!el) return;
        e.preventDefault();
        lenis.scrollTo(el, { offset: -HEADER_OFFSET, duration: 1.2 });
        if (history.pushState) { try { history.pushState(null, '', '#' + id); } catch (err) { /* file:// */ } }
    });
})();


/**
 * SCROLL PERFORMANCE
 * While the page is moving, live backdrop blur behind the glass cards is switched off (see mobile.css),
 * which is the single most expensive thing a phone GPU repaints on every scroll frame.
 */
(function () {
    const root = document.documentElement;
    let t = 0;
    window.addEventListener('scroll', function () {
        if (!root.classList.contains('lp-scrolling')) root.classList.add('lp-scrolling');
        clearTimeout(t);
        t = setTimeout(function () { root.classList.remove('lp-scrolling'); }, 160);
    }, { passive: true });
})();


/**
 * MOBILE APP LAYER (pairs with the "MOBILE APP LAYER" block in css/mobile.css)
 * Post-processes the sections that the shared renderer builds, so data/ and js/ stay untouched:
 *   - bottom dock + scroll progress line      - hero avatar and staggered entrance
 *   - swipe rails with "View all" (certificates, projects show 6 first; badges, internships swipe)
 *   - skills marquee, about "Read more", resume iframe removed on phones
 * Change the 6 in LIMIT below to show more / fewer items before "View all".
 */
(function () {
    'use strict';
    if (innerWidth > 820) return;
    var LIMIT = 6;
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
    var raf = function (f) { var q = 0; return function () { if (q) return; q = 1; requestAnimationFrame(function () { q = 0; f(); }); }; };

    var rails = [
        { sec: 'certifications', el: '#certBentoGrid', item: '.bento-cert-card', limit: LIMIT, label: 'certificates' },
        { sec: 'badges', el: '.bento-badges-matrix', item: '.bento-badge-card' },
        { sec: 'internships', el: '.internships-timeline', item: '.internship-card' },
        { sec: 'projects', el: '.pj-grid', item: '.pj-card', limit: LIMIT, label: 'projects' }
    ];
    var tabs = [
        ['home', 'Home', 'fa-house', ['home']],
        ['about', 'About', 'fa-user', ['about', 'skills']],
        ['certifications', 'Proof', 'fa-award', ['certifications', 'badges', 'internships']],
        ['projects', 'Work', 'fa-layer-group', ['projects']],
        ['contact', 'Contact', 'fa-paper-plane', ['resume', 'contact', 'get-in-touch']]
    ];

    function dock() {
        if ($('.m-dock')) return;
        var d = document.createElement('div');   // not <nav>: css/style.css has a global nav{top:0;width:100%} rule
        d.className = 'm-dock';
        d.setAttribute('role', 'navigation');
        d.setAttribute('aria-label', 'Quick navigation');
        d.innerHTML = '<span class="m-pill"></span>' + tabs.map(function (t) {
            return '<a href="#' + t[0] + '"><i class="fas ' + t[2] + '"></i>' + t[1] + '</a>';
        }).join('');
        document.body.appendChild(d);
        var links = $$('a', d);
        function set(i) { d.style.setProperty('--i', i); links.forEach(function (a, k) { a.classList.toggle('on', k === i); }); }
        set(0);
        d.addEventListener('click', function () { if (navigator.vibrate) navigator.vibrate(8); });
        var io = new IntersectionObserver(function (es) {
            es.forEach(function (e) {
                if (!e.isIntersecting) return;
                tabs.forEach(function (t, i) { if (t[3].indexOf(e.target.id) > -1) set(i); });
            });
        }, { rootMargin: '-45% 0px -50% 0px' });
        $$('main > section').forEach(function (s) { io.observe(s); });
    }

    function progress() {
        if ($('.m-top')) return;
        var t = document.createElement('div'), i;
        t.className = 'm-top';
        t.innerHTML = '<i></i>';
        document.body.appendChild(t);
        i = t.firstChild;
        var f = raf(function () {
            var h = document.documentElement.scrollHeight - innerHeight;
            i.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')';
        });
        addEventListener('scroll', f, { passive: true });
        f();
    }

    function hero() {
        var h = $('#home .hero-content');
        if (!h || h.dataset.m) return;
        h.dataset.m = 1;
        var a = document.createElement('div');
        a.className = 'm-avatar';
        a.innerHTML = '<img src="../assets/profile.jpg" alt="Sudeen Jain H R" width="104" height="104" decoding="async">';
        h.insertBefore(a, h.firstChild);
        $$(':scope > *', h).forEach(function (e, i) { e.style.setProperty('--i', i); });
    }

    function about() {
        var c = $('#about .about-card');
        if (!c || c.dataset.m) return;
        c.dataset.m = 1;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'm-readmore';
        b.innerHTML = 'Read more <i class="fas fa-chevron-down"></i>';
        b.onclick = function () { b.firstChild.nodeValue = c.classList.toggle('m-open') ? 'Show less ' : 'Read more '; };
        c.insertBefore(b, $('.about-tags', c));
    }

    function skills() {
        var c = $('#skills .skills-container');
        if (!c || c.dataset.m) return;
        var b = $$('.skill-badge', c);
        if (b.length < 4) return;
        c.dataset.m = 1;
        var h = Math.ceil(b.length / 2);
        c.textContent = '';
        [b.slice(0, h), b.slice(h)].forEach(function (row, i) {
            var t = document.createElement('div');
            t.className = 'm-track' + (i ? ' rev' : '');
            [0, 1].forEach(function (k) {
                row.forEach(function (x) {
                    var n = x.cloneNode(true);
                    n.removeAttribute('data-aos'); n.removeAttribute('data-aos-delay');
                    n.className = 'skill-badge';
                    if (k) n.setAttribute('aria-hidden', 'true');
                    t.appendChild(n);
                });
            });
            c.appendChild(t);
        });
    }

    /* ---- swipe rails ---- */
    function isAll(r) {
        var t = $('.bento-filter-tab.active', r.s), q = $('#pjSearch', r.s);
        return (!t || (t.dataset.filter || t.dataset.pj) === 'all') && !(q && q.value.trim());
    }

    function bar(r) {
        var e = r.e, b = r.bar.firstChild, max = e.scrollWidth - e.clientWidth;
        b.style.width = Math.max(14, e.clientWidth / e.scrollWidth * 100) + '%';
        b.style.transform = 'translateX(' + (max > 0 ? e.scrollLeft / max : 0) * (r.bar.clientWidth - b.offsetWidth) + 'px)';
    }

    function active(r) {                      // runs only once the swipe has settled, so scrolling never waits on it
        var e = r.e, mid = e.scrollLeft + e.clientWidth / 2, best, bd = 1e9;
        $$(':scope > *', e).forEach(function (c) {
            c.classList.remove('is-active');
            if (!c.offsetWidth) return;
            var d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
            if (d < bd) { bd = d; best = c; }
        });
        if (best) best.classList.add('is-active');
    }

    function update(r) { bar(r); active(r); }

    function limit(r) {
        var open = r.s.classList.contains('m-expanded'), all = isAll(r), n = 0;
        if (r.limit) {
            $$(r.item, r.e).forEach(function (c) {
                var hid = c.style.display === 'none' || c.classList.contains('pj-hide');
                c.classList.toggle('m-extra', !!(!hid && all && !open && ++n > r.limit));
            });
            r.more.hidden = !all;
            r.more.innerHTML = open ? 'Show less <i class="fas fa-arrow-up"></i>'
                : 'View all ' + r.total + ' ' + r.label + ' <i class="fas fa-arrow-right"></i>';
        }
        update(r);
    }

    function build(r) {
        r.s = document.getElementById(r.sec);
        r.e = r.s && $(r.el, r.s);
        if (!r.e || r.e.dataset.m || !$(r.item, r.e)) return;
        r.e.dataset.m = 1;
        r.total = $$(r.item, r.e).length;
        r.bar = document.createElement('div');
        r.bar.className = 'm-bar';
        r.bar.innerHTML = '<i></i>';
        r.e.parentNode.insertBefore(r.bar, r.e.nextSibling);
        var f = raf(function () { bar(r); }), st;
        r.e.addEventListener('scroll', function () { f(); clearTimeout(st); st = setTimeout(function () { active(r); }, 90); }, { passive: true });
        addEventListener('resize', function () { update(r); });
        if (r.limit) {
            r.more = document.createElement('button');
            r.more.type = 'button';
            r.more.className = 'm-more';
            r.bar.parentNode.insertBefore(r.more, r.bar.nextSibling);
            r.more.onclick = function () {
                var open = r.s.classList.toggle('m-expanded');
                r.e.scrollLeft = 0;
                limit(r);
                if (!open) { if (window.__lenis) window.__lenis.scrollTo(r.s, { offset: -70 }); else r.s.scrollIntoView(); }
            };
            var re = function () { setTimeout(function () { r.e.scrollLeft = 0; limit(r); }, 200); };   // after the filter / search has applied
            $$('.bento-filter-tab', r.s).forEach(function (b) { b.addEventListener('click', re); });
            var q = $('#pjSearch', r.s);
            if (q) q.addEventListener('input', re);
        }
        limit(r);
    }

    function tick() {
        dock(); progress(); hero(); about(); skills();
        var pv = $('#resume .resume-preview');   // no PDF/preview on phones: just the View and Download buttons
        if (pv) pv.remove();
        rails.forEach(build);
    }

    tick();
    document.addEventListener('showcase-ready', tick);
    var t, mo = new MutationObserver(function () { clearTimeout(t); t = setTimeout(tick, 120); });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 12000);
})();