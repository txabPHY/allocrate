// ── Picking up where you left off ──
// The library (library.js) saves itself in this browser. This file is the
// sorter's side of that: the "welcome back." card on the landing screen,
// and the "saved in this browser · clear" line under the sorter.
// Loaded after app.js, so it can use app.js's functions.

// ── Landing screen: "welcome back." card ──

function timeAgo(timestamp) {
    const minutes = Math.round((Date.now() - timestamp) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
}

function plural(count, word) {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function showResumeCard() {
    const total = library.tracks.length;
    const inbox = inboxTracks().length;
    const sorted = total - inbox;
    const { tracksOfCrate } = crateIndex();

    const parts = [`${sorted} of ${total} sorted`, plural(tracksOfCrate.size, 'crate')];
    if (library.savedAt) parts.push(`saved ${timeAgo(library.savedAt)}`);
    document.getElementById('resume-summary').textContent = parts.join(' · ');
    document.getElementById('resume-progress-fill').style.width = (sorted / total * 100) + '%';

    // Nothing left in the inbox? Then "continue" just shows your crates
    document.getElementById('resume-continue').textContent =
        inbox > 0 ? `sort ${plural(inbox, 'track')} in your inbox` : 'see your crates';

    document.getElementById('landing').classList.add('has-session');
}

function continueSession() {
    resumeSorting();
    dismissLanding();
    showSaveStatus();
}

// Shows the import button instead of the card. Importing adds to the
// library, it never replaces it, so this can't lose anything.
function showImportInstead() {
    document.getElementById('landing').classList.remove('has-session');
}

// ── "saved in this browser · clear" line under the sorter ──

function showSaveStatus() {
    const status = document.getElementById('save-status');
    const text = document.getElementById('save-status-text');
    status.hidden = false;
    status.classList.toggle('failed', lastSaveFailed);
    text.textContent = lastSaveFailed
        ? "couldn't save, this library is too big for browser storage"
        : 'saved in this browser';
}

// library.js fires this after every save attempt
document.addEventListener('librarysaved', showSaveStatus);

// First tap asks, second tap clears. Clearing starts over from the landing page.
function askToClear() {
    document.getElementById('save-status').classList.add('confirming');
}

function cancelClear() {
    document.getElementById('save-status').classList.remove('confirming');
}

function confirmClear() {
    clearLibrary();
    location.reload();
}

// ── On page load ──

if (library.tracks.length > 0) showResumeCard();
