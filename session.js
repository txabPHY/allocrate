// ── Saved session ──
// Keeps your sorting progress in this browser (localStorage), so a refresh
// or a closed tab doesn't lose anything. Nothing leaves your computer.
//
// Loaded after app.js, so it can use app.js's variables (tracks,
// currentQueue, customBins...) and app.js can call saveSoon().
//
// Two storage keys:
//   allocrate.session      everything except the imported XML (small, saved often)
//   allocrate.originalXML  the rekordbox XML exactly as imported (can be huge,
//                          so it is saved once per import, not on every tap)

const SESSION_KEY = 'allocrate.session';
const XML_KEY = 'allocrate.originalXML';
const SESSION_VERSION = 1;   // bump this if the saved shape changes

let saveTimer = null;
let savedSessionData = null; // what we found in storage on page load

// ── Writing ──

// Saving a big library takes a few milliseconds, so instead of saving on
// every single tap we wait until things go quiet for a moment.
function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSessionNow, 300);
}

function saveSessionNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (tracks.length === 0) return;

    // currentQueue and skippedTracks hold the same track objects as `tracks`.
    // JSON can't store "the same object", so we store positions in `tracks`.
    const positionOf = new Map(tracks.map((track, i) => [track, i]));

    const data = {
        version: SESSION_VERSION,
        savedAt: Date.now(),
        tracks: tracks,
        queue: currentQueue.map(track => positionOf.get(track)),
        skipped: skippedTracks.map(track => positionOf.get(track)),
        currentIndex: currentIndex,
        customBins: customBins,
        customBinCount: customBinCount,
        activePresets: [...activePresets],
        multiMode: multiMode,
        importedFromFiles: importedFromFiles,
    };

    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(data));
        showSaveStatus('saved');
    } catch (err) {
        // Usually "quota exceeded": browsers allow roughly 5 MB per site
        showSaveStatus('failed');
    }
}

// Called once per import. If the XML is too big for storage we skip it:
// export still works without it (it builds a fresh rekordbox document).
function saveOriginalXML() {
    try {
        if (originalXML) {
            localStorage.setItem(XML_KEY, originalXML);
        } else {
            localStorage.removeItem(XML_KEY);
        }
    } catch (err) {
        try { localStorage.removeItem(XML_KEY); } catch (e) { /* storage blocked */ }
    }
}

// Save straight away if the tab is closing with a save still waiting
window.addEventListener('pagehide', () => {
    if (saveTimer) saveSessionNow();
});

function clearSavedSession() {
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(XML_KEY);
    } catch (err) { /* storage blocked — nothing to clear */ }
}

// ── Reading ──

// Returns the saved session, or null if there isn't a usable one
function readSavedSession() {
    try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        const looksRight = data
            && data.version === SESSION_VERSION
            && Array.isArray(data.tracks)
            && data.tracks.length > 0
            && Array.isArray(data.queue);
        return looksRight ? data : null;
    } catch (err) {
        return null; // blocked storage or damaged JSON
    }
}

function restoreSession(data) {
    tracks = data.tracks;
    skippedTracks = data.skipped.map(i => tracks[i]).filter(Boolean);

    // On the first pass the queue *is* the tracks list; on the skipped
    // pass it's a separate list. Rebuild whichever it was.
    const isFirstPass = data.queue.length === tracks.length
        && data.queue.every((trackIndex, i) => trackIndex === i);
    currentQueue = isFirstPass ? tracks : data.queue.map(i => tracks[i]).filter(Boolean);
    currentIndex = Math.min(data.currentIndex || 0, currentQueue.length);

    customBins = data.customBins || [];
    customBinCount = data.customBinCount || customBins.length;
    activePresets = new Set(data.activePresets || ['mood']);
    multiMode = !!data.multiMode;
    importedFromFiles = !!data.importedFromFiles;

    try {
        originalXML = localStorage.getItem(XML_KEY);
    } catch (err) {
        originalXML = null;
    }

    document.getElementById('mode-toggle').classList.toggle('active', multiMode);
    renderPresetPills();
    renderBins();
    showCrateView();
    if (currentIndex >= currentQueue.length) {
        showFinished();
    } else {
        showTrack();
    }
    showSaveStatus('saved');
}

// ── Landing screen: "continue where you left off" ──

function timeAgo(timestamp) {
    const minutes = Math.round((Date.now() - timestamp) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
}

function showResumeCard(data) {
    const sorted = data.tracks.filter(t => Array.isArray(t.bin) ? t.bin.length > 0 : t.bin).length;
    const crateNames = new Set();
    for (const track of data.tracks) {
        const bins = Array.isArray(track.bin) ? track.bin : (track.bin ? [track.bin] : []);
        for (const bin of bins) crateNames.add(bin);
    }
    const total = data.tracks.length;
    const crates = crateNames.size;

    document.getElementById('resume-summary').textContent =
        `${sorted} of ${total} sorted · ${crates} crate${crates === 1 ? '' : 's'} · saved ${timeAgo(data.savedAt)}`;
    document.getElementById('resume-progress-fill').style.width = (sorted / total * 100) + '%';

    document.getElementById('landing').classList.add('has-session');
}

function continueSession() {
    restoreSession(savedSessionData);
    dismissLanding();
}

// "start fresh" only hides the card. The old save stays until a new
// import replaces it, so one stray tap can't wipe hours of sorting.
function startFresh() {
    document.getElementById('landing').classList.remove('has-session');
}

// ── "saved in this browser · clear" line under the sorter ──

function showSaveStatus(state) {
    const status = document.getElementById('save-status');
    const text = document.getElementById('save-status-text');
    status.hidden = false;
    status.classList.toggle('failed', state === 'failed');
    text.textContent = state === 'failed'
        ? "couldn't save, this library is too big for browser storage"
        : 'saved in this browser';
}

// First tap asks, second tap clears. Clearing starts over from the landing page.
function askToClear() {
    document.getElementById('save-status').classList.add('confirming');
}

function cancelClear() {
    document.getElementById('save-status').classList.remove('confirming');
}

function confirmClear() {
    clearSavedSession();
    location.reload();
}

// ── On page load ──

savedSessionData = readSavedSession();
if (savedSessionData) showResumeCard(savedSessionData);
