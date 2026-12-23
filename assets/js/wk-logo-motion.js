// 1. Smooth Willskrakt Logo Split-and-Glide Motion on Scroll
// 2. Lenis 60fps/120fps Inertial Smooth Scrolling across the entire website
(function () {
    // ── LOGO MOTION ──
    const logoLink = document.querySelector('.wk-logo');
    const header = document.getElementById('wkHeader');
    if (logoLink && header) {
        const origImg = logoLink.querySelector('img');
        if (origImg) {
            const src = origImg.getAttribute('src') || 'assets/img/logo.svg';
            const alt = origImg.getAttribute('alt') || 'Willskrakt';
            logoLink.innerHTML = `
                <img src="${src}" alt="${alt}" class="wk-logo-mark">
                <img src="${src}" alt="${alt}" class="wk-logo-word" aria-hidden="true">
            `;
        }
        const onScroll = () => {
            header.classList.toggle('is-scrolled', window.scrollY > 36);
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
    }

    // ── LENIS 60FPS INERTIAL SMOOTH SCROLL (Clay / Humanise / Apple feel) ──
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/lenis@1.1.18/dist/lenis.min.js';
    s.async = true;
    s.onload = function () {
        if (typeof window.Lenis !== 'function') return;
        const lenis = new window.Lenis({
            duration: 1.2,
            easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
            smoothWheel: true,
            wheelMultiplier: 0.95,
            touchMultiplier: 1.5
        });

        function raf(time) {
            lenis.raf(time);
            requestAnimationFrame(raf);
        }
        requestAnimationFrame(raf);

        // Smooth anchor links (e.g. "↓ Scroll to Explore")
        document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
            anchor.addEventListener('click', function (e) {
                const targetId = anchor.getAttribute('href');
                if (!targetId || targetId === '#') return;
                const el = document.querySelector(targetId);
                if (el) {
                    e.preventDefault();
                    lenis.scrollTo(el, { offset: -84 });
                }
            });
        });
    };
    document.head.appendChild(s);

    // ── CUSTOM 1:1 INSTANT BLACK DOT CURSOR WITH "VIEW" ONLY ON CARDS & MEDIA ──
    if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        const cursor = document.createElement('div');
        cursor.className = 'wk-cursor is-hidden';
        cursor.innerHTML = '<span class="wk-cursor-label">VIEW</span>';
        document.body.appendChild(cursor);
        document.body.classList.add('wk-has-cursor');

        let started = false;

        // Instant 1:1 sync with real mouse — zero lag
        document.addEventListener('mousemove', function (e) {
            cursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
            if (!started) {
                started = true;
                cursor.classList.remove('is-hidden');
            }
        }, { passive: true });

        document.addEventListener('mouseleave', function () {
            cursor.classList.add('is-hidden');
        });
        document.addEventListener('mouseenter', function () {
            if (started) cursor.classList.remove('is-hidden');
        });

        // Expand to "VIEW" ONLY on cards & video showcases (never on small text links, navbar, footer, or pills)
        const VIEW_CARDS = '.wk-service-card, .wk-blog-card, .wk-blog-featured, .wk-editorial-card, .wk-job-card, .wk-leader-card, .wk-svc-visual video';
        const TEXT_FIELDS = 'input, textarea, select';

        document.addEventListener('mouseover', function (e) {
            if (e.target.closest(TEXT_FIELDS)) {
                cursor.classList.add('is-hidden');
                cursor.classList.remove('is-view');
                return;
            }
            if (e.target.closest(VIEW_CARDS)) {
                cursor.classList.remove('is-hidden');
                cursor.classList.add('is-view');
            } else {
                cursor.classList.remove('is-hidden');
                cursor.classList.remove('is-view');
            }
        }, { passive: true });
    }
})();
