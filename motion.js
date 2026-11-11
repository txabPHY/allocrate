// ── Motion: the playful bits ──
// The track card flying into its crate, and confetti when everything is
// sorted. Purely decoration: if any of this fails, sorting still works.
// Everything here is skipped when the system asks for reduced motion.

function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isOnScreen(rect) {
    return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight
        && rect.right > 0 && rect.left < window.innerWidth;
}

// Where a sleeve should land for this crate: its crate box if you can see it
// (desktop), otherwise the bin button you pressed (phones, where crates are
// further down the page)
function landingSpotFor(crate) {
    const box = document.querySelector(`.crate-card[data-crate-id="${crate.id}"] .crate-box`);
    if (box && isOnScreen(box.getBoundingClientRect())) return box.getBoundingClientRect();
    const button = Array.from(document.querySelectorAll('#bin-buttons button'))
        .find(b => b.dataset.bin === crate.name);
    return button ? button.getBoundingClientRect() : null;
}

// A coloured "sleeve" the size of the track card shrinks and arcs into each crate.
// `from` is the track card's position, measured before the next track replaces it.
function flyIntoCrates(crateIds, from, title) {
    if (prefersReducedMotion() || !from || !Element.prototype.animate) return;

    for (const crateId of crateIds) {
        const crate = findCrate(crateId);
        const to = crate && landingSpotFor(crate);
        if (!to) continue;

        const sleeve = document.createElement('div');
        sleeve.className = 'flying-sleeve';
        sleeve.textContent = title;
        sleeve.style.background = crate.colour.bg;
        sleeve.style.color = crate.colour.text;
        sleeve.style.left = from.left + 'px';
        sleeve.style.top = from.top + 'px';
        sleeve.style.width = from.width + 'px';
        sleeve.style.height = from.height + 'px';
        document.body.appendChild(sleeve);

        // distance between the two centres, and how small to end up
        const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
        const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
        const endScale = Math.max(0.08, 36 / from.width);

        sleeve.animate([
            { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
            // halfway: a little lift, so it arcs rather than sliding
            { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 30}px) scale(${(1 + endScale) / 2.4}) rotate(-5deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(-10deg)`, opacity: 0.2 },
        ], { duration: 480, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' })
            .onfinish = () => sleeve.remove();
    }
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
