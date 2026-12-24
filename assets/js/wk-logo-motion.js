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
})();
