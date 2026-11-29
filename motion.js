// ── Motion: the playful bits ──
// Confetti when everything is sorted. Purely decoration: if it fails,
// sorting still works.
// Everything here is skipped when the system asks for reduced motion.

function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// A burst of confetti in your crates' colours, from the "all sorted." heading
function celebrate() {
    if (prefersReducedMotion() || !Element.prototype.animate) return;
    const title = document.querySelector('.finished-title');
    if (!title) return;
    const origin = title.getBoundingClientRect();

    let colours = library.crates.map(crate => crate.colour.bg);
    if (colours.length === 0) colours = ['#FF3D9A', '#FFD740', '#00F0C0', '#A855F7', '#6EB8FF'];

    for (let i = 0; i < 70; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti';
        piece.style.background = colours[i % colours.length];
        piece.style.left = (origin.left + 40 + Math.random() * 120) + 'px';
        piece.style.top = (origin.top + origin.height / 2) + 'px';
        piece.style.width = (6 + Math.random() * 5) + 'px';
        piece.style.height = (9 + Math.random() * 7) + 'px';
        document.body.appendChild(piece);

        // shoot upwards at a random angle, then fall with "gravity"
        const angle = (-160 + Math.random() * 140) * Math.PI / 180;
        const speed = 180 + Math.random() * 300;
        const dx = Math.cos(angle) * speed;
        const dy = Math.sin(angle) * speed;
        const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540);

        piece.animate([
            { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
            { transform: `translate(${dx}px, ${dy}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.4 },
            { transform: `translate(${dx * 1.3}px, ${dy + 380}px) rotate(${spin}deg)`, opacity: 0 },
        ], { duration: 1300 + Math.random() * 700, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' })
            .onfinish = () => piece.remove();
    }
}
