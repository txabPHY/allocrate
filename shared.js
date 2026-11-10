// Code used by every page (index.html and idengine.html).

// ── Feedback link ──
// Change this to your real address. Every "found a bug?" link on the
// site reads it from here, so this is the only place to edit.
const FEEDBACK_EMAIL = 'feedback@example.com';

function setUpFeedbackLinks() {
    const subject = encodeURIComponent('Allocrate feedback');
    for (const link of document.querySelectorAll('.feedback-link')) {
        link.href = `mailto:${FEEDBACK_EMAIL}?subject=${subject}`;
    }
}

// ── Help popup ──
// On desktop the popup opens on hover (pure CSS). Touch screens have no
// hover, so a tap on "?" toggles an "open" class instead, and a tap
// anywhere outside the popup (or the Escape key) closes it again.
function setUpHelpPopup() {
    const wrap = document.getElementById('help-wrap');
    const button = document.getElementById('help-btn');
    if (!wrap || !button) return;

    function setOpen(open) {
        wrap.classList.toggle('open', open);
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    button.addEventListener('click', () => {
        setOpen(!wrap.classList.contains('open'));
    });

    document.addEventListener('click', (event) => {
        if (!wrap.contains(event.target)) setOpen(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            setOpen(false);
            button.blur(); // otherwise :focus-within keeps it visible
        }
    });
}

setUpFeedbackLinks();
setUpHelpPopup();
