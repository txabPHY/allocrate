// The sorter. Tracks, crates and saving live in library.js (loaded first);
// this file is the tap-to-sort screen, importing, and exporting.

// The rekordbox XML as imported, kept so export can amend it rather than
// build a new one. Saved separately from the library because it can be huge.
let originalXML = null;

const presets = {
    mood: [
        { name: "dark",        bg: "linear-gradient(135deg, #3B1F8C, #0E0028)", text: "#C4B5FD", shadow: "#07001A" },
        { name: "euphoric",    bg: "linear-gradient(135deg, #FF3D9A, #C80052)", text: "#fff",    shadow: "#8A0038" },
        { name: "groovy",      bg: "linear-gradient(135deg, #A855F7, #6200D0)", text: "#fff",    shadow: "#430090" },
        { name: "melancholic", bg: "linear-gradient(135deg, #6EB8FF, #0032CC)", text: "#fff",    shadow: "#001FA0" },
        { name: "uplifting",   bg: "linear-gradient(135deg, #FFD740, #FF7A00)", text: "#3d1800", shadow: "#CC5500" },
        { name: "hypnotic",    bg: "linear-gradient(135deg, #00F0C0, #0099C6)", text: "#003830", shadow: "#007090" }
    ],
    timing: [
        { name: "warm up",     bg: "linear-gradient(135deg, #69FF9E, #00A850)", text: "#023520", shadow: "#007A3A" },
        { name: "rolling",     bg: "linear-gradient(135deg, #FF9500, #CC3300)", text: "#fff",    shadow: "#8A2200" },
        { name: "peak time",   bg: "linear-gradient(135deg, #FF5757, #CC0011)", text: "#fff",    shadow: "#8C000B" },
        { name: "closing",     bg: "linear-gradient(135deg, #2D1B00, #0A0400)", text: "#D4A76A", shadow: "#050200" },
        { name: "after hours", bg: "linear-gradient(135deg, #7878FF, #3000AA)", text: "#fff",    shadow: "#200075" }
    ],
    genre: [
        { name: "house",       bg: "linear-gradient(135deg, #FF7860, #E00028)", text: "#fff",    shadow: "#9E001C" },
        { name: "techno",      bg: "linear-gradient(135deg, #1A2744, #050912)", text: "#6B8BB0", shadow: "#020509" },
        { name: "garage",      bg: "linear-gradient(135deg, #00E8A8, #00845E)", text: "#012922", shadow: "#006044" },
        { name: "drum & bass", bg: "linear-gradient(135deg, #E950F8, #7800A8)", text: "#fff",    shadow: "#500070" },
        { name: "jungle",      bg: "linear-gradient(135deg, #AAFF00, #3C8C00)", text: "#1a2e05", shadow: "#2A6200" },
        { name: "disco",       bg: "linear-gradient(135deg, #FFE53B, #E08000)", text: "#3d1800", shadow: "#A85A00" },
        { name: "ambient",     bg: "linear-gradient(135deg, #38B6FF, #0044CC)", text: "#fff",    shadow: "#0030A0" },
        { name: "breaks",      bg: "linear-gradient(135deg, #FF44CC, #880066)", text: "#fff",    shadow: "#5E0047" }
    ]
};
// Which preset groups are switched on. Saved in library.settings.
let activePresets = new Set(library.settings.activePresets);

function hslToRgb(h, s, l) {
    s /= 100;
    l /= 100;
    const a = s * Math.min(l, 1 - l);
    const f = n => {
        const k = (n + h / 30) % 12;
        return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
    };
    return [f(0), f(8), f(4)];
}

function nextBinColour() {
    // golden angle (137.5°) keeps each new colour far from the last ones
    const hue = (25 + library.settings.customBinCount * 137.5) % 360;
    library.settings.customBinCount++;

    const bg = `linear-gradient(135deg, hsl(${hue}, 90%, 65%), hsl(${(hue + 30) % 360}, 95%, 42%))`;
    const shadow = `hsl(${(hue + 15) % 360}, 90%, 28%)`;

    const [r, g, b] = hslToRgb(hue, 90, 54);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    const text = brightness > 150 ? "#1a1a1a" : "#fff";

    return { bg, text, shadow };
}

// The sorter works through a queue of track ids, starting with the inbox
// (tracks in no crate). Skipped ids get a second pass at the end.
let queue = [];
let currentIndex = 0;
let skipped = [];

let multiMode = library.settings.multiMode;
let selectedBins = [];   // multi-crate mode: bins picked for the current track
let isFinished = false;
let moreInfoOpen = false;

function currentTrack() {
    return findTrack(queue[currentIndex]);
}

const previewAudio = new Audio();
let previewUrl = null;
let previewRequestId = 0;

previewAudio.onended = function () {
    const btn = document.getElementById('preview-btn');
    if (btn) {
        btn.textContent = '▶';
        btn.classList.remove('playing');
    }
};

function jsonp(url, callback) {
    const cbName = '__deezer_' + Date.now();
    window[cbName] = function (data) {
        delete window[cbName];
        if (script.parentNode) script.parentNode.removeChild(script);
        callback(data);
    };
    const script = document.createElement('script');
    script.onerror = function () {
        delete window[cbName];
        if (script.parentNode) script.parentNode.removeChild(script);
        callback(null);
    };
    script.src = url + '&callback=' + cbName;
    document.head.appendChild(script);
}

function loadPreview(track) {
    stopPreview();
    previewUrl = null;
    document.getElementById('preview-btn').disabled = true;
    document.getElementById('no-preview-msg').textContent = '';

    const reqId = ++previewRequestId;
    const q = encodeURIComponent(`artist:"${track.artist}" track:"${track.title}"`);

    jsonp(`https://api.deezer.com/search?q=${q}&limit=1&output=jsonp`, function (data) {
        if (reqId !== previewRequestId) return;
        const btn = document.getElementById('preview-btn');
        const msg = document.getElementById('no-preview-msg');
        if (data && data.data && data.data.length > 0 && data.data[0].preview) {
            previewUrl = data.data[0].preview;
            btn.disabled = false;
        } else {
            msg.textContent = 'no preview available';
        }
    });
}

function togglePreview() {
    if (!previewUrl) return;
    const btn = document.getElementById('preview-btn');
    if (previewAudio.paused) {
        previewAudio.src = previewUrl;
        previewAudio.play();
        btn.textContent = '⏸';
        btn.classList.add('playing');   // the button becomes a spinning record
    } else {
        previewAudio.pause();
        btn.textContent = '▶';
        btn.classList.remove('playing');
    }
}

function stopPreview() {
    previewAudio.pause();
    const btn = document.getElementById('preview-btn');
    if (btn) {
        btn.textContent = '▶';
        btn.classList.remove('playing');
    }
}


// Returns the COLLECTION's tracks as fields ready for addTrack()
function parseRekordboxXML(xmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, "application/xml");

    const collection = doc.getElementsByTagName("COLLECTION")[0];
    if (!collection) return [];

    const parsed = [];
    for (const node of collection.getElementsByTagName("TRACK")) {
        parsed.push({
            title:       node.getAttribute("Name") || "",
            artist:      node.getAttribute("Artist") || "",
            bpm:         node.getAttribute("AverageBpm") || "",
            key:         node.getAttribute("Tonality") || "",
            year:        node.getAttribute("Year") || "",
            rekordboxId: node.getAttribute("TrackID") || "",
            location:    decodeLocation(node.getAttribute("Location")),
            status: 'owned',
            ownedVia: 'rekordbox',
            addedVia: 'rekordbox',
        });
    }
    return parsed;
}

/* ── Folder / file import (reads ID3 tags locally, nothing is uploaded) ── */

const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.aiff', '.aif', '.flac', '.m4a', '.aac'];

function isAudioFile(file) {
    // leading dot catches .DS_Store and macOS "._name.mp3" resource forks
    if (file.name.startsWith('.')) return false;
    const lower = file.name.toLowerCase();
    return AUDIO_EXTENSIONS.some(ext => lower.endsWith(ext));
}

function readTags(file) {
    return new Promise(resolve => {
        if (typeof jsmediatags === 'undefined') {
            resolve(null);
            return;
        }
        try {
            jsmediatags.read(file, {
                onSuccess: result => resolve(result && result.tags ? result.tags : null),
                onError: () => resolve(null)
            });
        } catch (err) {
            resolve(null);
        }
    });
}

// Frames arrive as plain strings, {data: ...}, or arrays of either — flatten to text.
function frameText(frame) {
    if (frame === undefined || frame === null) return '';
    if (typeof frame === 'string') return frame.trim();
    if (typeof frame === 'number') return String(frame);
    if (Array.isArray(frame)) {
        for (const entry of frame) {
            const value = frameText(entry);
            if (value) return value;
        }
        return '';
    }
    if (typeof frame === 'object' && frame.data !== undefined) return frameText(frame.data);
    return '';
}

// TXXX holds user-defined frames; Mixed In Key writes INITIALKEY/BPM here.
function txxxValue(tags, wantedDescription) {
    const raw = tags.TXXX;
    if (!raw) return '';
    const list = Array.isArray(raw) ? raw : [raw];
    for (const frame of list) {
        const payload = frame && frame.data;
        if (!payload || typeof payload !== 'object') continue;
        const description = String(payload.user_description || '').toLowerCase().replace(/[^a-z]/g, '');
        if (description === wantedDescription) return String(payload.data || '').trim();
    }
    return '';
}

function tagBpm(tags) {
    const raw = frameText(tags.TBPM) || txxxValue(tags, 'bpm') || txxxValue(tags, 'tempo');
    const parsed = parseFloat(raw);
    return isFinite(parsed) && parsed > 0 ? String(parsed) : '';
}

function tagKey(tags) {
    return frameText(tags.TKEY) || txxxValue(tags, 'initialkey') || txxxValue(tags, 'key');
}

function tagYear(tags) {
    const raw = frameText(tags.year) || frameText(tags.TYER) || frameText(tags.TDRC) || frameText(tags.TDRL);
    const match = String(raw).match(/\d{4}/);
    return match ? match[0] : '';
}

// "Artist - Title.mp3" → {artist, title}; anything else keeps the whole stem as the title.
function fromFilename(file) {
    const stem = file.name.replace(/\.[^.]+$/, '').trim();
    const parts = stem.split(' - ');
    if (parts.length >= 2 && parts[0].trim()) {
        return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
    }
    return { artist: 'Unknown', title: stem };
}

// `path` is relative to the folder that was picked or dropped
function buildTrackFromFile(file, tags, path) {
    const fallback = fromFilename(file);
    const title = tags ? frameText(tags.title) : '';
    const artist = tags ? frameText(tags.artist) : '';
    return {
        title:  title || fallback.title,
        artist: artist || fallback.artist,
        bpm:    tags ? tagBpm(tags) : '',
        key:    tags ? tagKey(tags) : '',
        year:   tags ? tagYear(tags) : '',
        // browsers never expose absolute paths, so this is relative
        location: path,
        status: 'owned',
        ownedVia: 'file',
        addedVia: 'file',
    };
}

// Bounded concurrency: a whole library at once would spawn thousands of FileReaders.
async function readAllTags(files, onProgress) {
    const CONCURRENCY = 8;
    const results = new Array(files.length);
    let cursor = 0;
    let completed = 0;

    async function worker() {
        while (cursor < files.length) {
            const index = cursor++;
            results[index] = await readTags(files[index]);
            completed++;
            if (completed % 10 === 0 || completed === files.length) {
                onProgress(completed, files.length);
            }
        }
    }

    const workers = [];
    for (let i = 0; i < Math.min(CONCURRENCY, files.length); i++) workers.push(worker());
    await Promise.all(workers);
    return results;
}

// Small message bottom-left. Pass hideAfter (ms) to fade it away by itself.
let importStatusTimer = null;
function showImportStatus(text, hideAfter) {
    const el = document.getElementById('import-status');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(importStatusTimer);
    if (hideAfter) importStatusTimer = setTimeout(hideImportStatus, hideAfter);
}

function hideImportStatus() {
    document.getElementById('import-status').hidden = true;
}

/* ── One import button: works out what it was given ── */

// From the file pickers (the "import" button, or "choose a folder")
async function handleFilePick(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';   // so picking the same thing again still fires
    await importItems(files.map(file => ({ file: file, path: relativeInsideRoot(file) })));
}

// `items` is a list of { file, path }. Rekordbox XML and audio files are
// both accepted, in any mix; anything else is ignored.
async function importItems(items) {
    const xmlItems = items.filter(item => item.file.name.toLowerCase().endsWith('.xml'));
    const audioItems = items.filter(item => isAudioFile(item.file));

    if (xmlItems.length === 0 && audioItems.length === 0) {
        showImportStatus('nothing to import: choose a rekordbox .xml or audio files', 5000);
        return;
    }

    let added = 0;
    let alreadyThere = 0;
    function add(fields) {
        const result = addTrack(fields);
        if (result.isNew) added++; else alreadyThere++;
    }

    for (const item of xmlItems) {
        const text = await item.file.text();
        const parsed = parseRekordboxXML(text);
        if (parsed.length === 0) continue;   // not a rekordbox collection
        originalXML = text;                  // the newest XML is the one export amends
        parsed.forEach(add);
    }

    if (audioItems.length > 0) {
        showImportStatus(`reading tags… 0 / ${audioItems.length}`);
        const files = audioItems.map(item => item.file);
        const tagList = await readAllTags(files, (done, total) => {
            showImportStatus(`reading tags… ${done} / ${total}`);
        });
        audioItems.forEach((item, i) => add(buildTrackFromFile(item.file, tagList[i], item.path)));
    }

    if (added + alreadyThere === 0) {
        showImportStatus('no tracks found. Is that a rekordbox collection export?', 6000);
        return;
    }

    saveOriginalXML();
    startSorting();
    dismissLanding();

    let message = `added ${added} new track${added === 1 ? '' : 's'}`;
    if (alreadyThere > 0) message += ` · ${alreadyThere} already in your library`;
    showImportStatus(message, 5000);
}

// Dropping files or folders anywhere on the page imports them too.
// Folders have to be walked through by hand with the "entries" API.
async function filesFromDrop(dataTransfer) {
    const items = [];
    const entries = Array.from(dataTransfer.items || [])
        .map(item => item.webkitGetAsEntry ? item.webkitGetAsEntry() : null)
        .filter(Boolean);

    async function walk(entry, pathSoFar) {
        if (entry.isFile) {
            const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
            items.push({ file: file, path: pathSoFar + file.name });
        } else if (entry.isDirectory) {
            const reader = entry.createReader();
            // readEntries hands back at most ~100 at a time, so keep asking until it's empty
            while (true) {
                const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
                if (batch.length === 0) break;
                for (const child of batch) await walk(child, pathSoFar + entry.name + '/');
            }
        }
    }

    for (const entry of entries) {
        // a dropped folder's own name isn't part of the path, same as the folder picker
        if (entry.isDirectory) {
            const reader = entry.createReader();
            while (true) {
                const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
                if (batch.length === 0) break;
                for (const child of batch) await walk(child, '');
            }
        } else {
            await walk(entry, '');
        }
    }
    // Browsers without the entries API still give us plain files
    if (entries.length === 0) {
        for (const file of Array.from(dataTransfer.files || [])) items.push({ file: file, path: file.name });
    }
    return items;
}

function setUpDropZone() {
    let dragDepth = 0;   // dragenter/leave fire for every child element, so count them
    const isFileDrag = event => Array.from(event.dataTransfer.types || []).includes('Files');

    document.addEventListener('dragenter', event => {
        if (!isFileDrag(event)) return;
        dragDepth++;
        document.body.classList.add('dragging-files');
    });
    document.addEventListener('dragleave', () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) document.body.classList.remove('dragging-files');
    });
    document.addEventListener('dragover', event => {
        if (isFileDrag(event)) event.preventDefault();   // needed to allow dropping
    });
    document.addEventListener('drop', async event => {
        if (!isFileDrag(event)) return;
        event.preventDefault();   // stop the browser opening the file
        dragDepth = 0;
        document.body.classList.remove('dragging-files');
        importItems(await filesFromDrop(event.dataTransfer));
    });
}

/* ── Sorting ── */

// Fresh queue: everything in the inbox, in library order
function startSorting() {
    queue = inboxTracks().map(t => t.id);
    skipped = [];
    currentIndex = 0;
    saveSorter();
    showSorter();
}

// Carry on from where library.sorter says we were. Tracks deleted since are
// dropped; tracks added to the inbox since (e.g. from IDEngine) go on the end.
function resumeSorting() {
    const saved = library.sorter;
    const exists = new Set(library.tracks.map(t => t.id));

    queue = saved.queue.filter(id => exists.has(id));
    // count only the surviving tracks before the old position
    currentIndex = saved.queue.slice(0, saved.index).filter(id => exists.has(id)).length;
    skipped = saved.skipped.filter(id => exists.has(id));
    addNewInboxTracksToQueue();
    showSorter();
}

function addNewInboxTracksToQueue() {
    const known = new Set(queue.concat(skipped));
    for (const track of inboxTracks()) {
        if (!known.has(track.id)) queue.push(track.id);
    }
}

// Draws whichever sorter screen fits: the current track, or "all sorted."
function showSorter() {
    renderPresetPills();
    renderBins();
    showCrateView();
    if (currentIndex < queue.length) {
        showTrack();
    } else if (skipped.length > 0) {
        goToSkipped();
    } else {
        showFinished();
    }
}

// Copies the sorter's position and settings into the library, then saves
function saveSorter() {
    library.sorter = { queue: queue, index: currentIndex, skipped: skipped };
    library.settings.activePresets = [...activePresets];
    library.settings.multiMode = multiMode;
    saveLibrarySoon();
}

// Moves on after the current track is dealt with
// Moves on after the current track is dealt with
function nextTrack() {
    currentIndex++;
    saveSorter();
    if (currentIndex < queue.length) {
        showTrack();
    } else if (skipped.length > 0) {
        goToSkipped();
    } else {
        showFinished();
        celebrate();   // motion.js: only when you actually finish, not on reload
    }
}

function showTrack() {
    const track = currentTrack();
    if (!track) return;

    isFinished = false;
    document.getElementById('sorting-ui').classList.remove('hidden');
    document.getElementById('finished-state').classList.remove('visible');

    const card = document.querySelector('.track-card');
    card.classList.remove('animate');
    void card.offsetWidth;   // forces the browser to restart the entrance animation
    card.classList.add('animate');

    selectedBins = [];
    document.getElementById('next-btn').hidden = true;
    if (multiMode) renderBins();

    document.getElementById('track-name').textContent = track.title;
    document.getElementById('track-artist').textContent = track.artist;
    document.getElementById('track-wanted').hidden = track.status !== 'wanted';
    moreInfoOpen = false;
    renderTrackDetails();
    loadPreview(track);

    document.getElementById('track-counter').textContent = (currentIndex + 1) + ' / ' + queue.length;
    document.getElementById('progress-fill').style.width = (currentIndex / queue.length * 100) + '%';
}

// Which preset group a bin name belongs to, or 'custom'
function groupOfBin(name) {
    for (const [group, bins] of Object.entries(presets)) {
        if (bins.some(bin => bin.name === name)) return group;
    }
    return 'custom';
}

// Puts the current track in the crate for this bin (creating the crate the first time)
// Puts the current track in the crate for this bin (creating the crate the
// first time) and returns the crate's id
function putCurrentTrackInBin(binName) {
    const bin = findBinData(binName);
    const crate = ensureCrate(binName, bin, groupOfBin(binName));
    putTrackInCrate(queue[currentIndex], crate.id);
    return crate.id;
}

function selectBin(binName) {
    if (!multiMode) {
        // measure the card before the next track replaces it, for the fly animation
        const from = document.querySelector('.track-card').getBoundingClientRect();
        const title = currentTrack().title;
        const crateId = putCurrentTrackInBin(binName);
        showCrateView();
        flyIntoCrates([crateId], from, title);   // motion.js
        nextTrack();
        return;
    }

    // multi-crate mode: tapping toggles the bin, "next" confirms
    const idx = selectedBins.indexOf(binName);
    if (idx === -1) {
        selectedBins.push(binName);
    } else {
        selectedBins.splice(idx, 1);
    }
    renderBins();
    document.getElementById('next-btn').hidden = selectedBins.length === 0;
}

function confirmMultiSelection() {
    if (selectedBins.length === 0) return;
    const from = document.querySelector('.track-card').getBoundingClientRect();
    const title = currentTrack().title;
    const crateIds = selectedBins.map(putCurrentTrackInBin);
    selectedBins = [];
    document.getElementById('next-btn').hidden = true;
    showCrateView();
    flyIntoCrates(crateIds, from, title);
    nextTrack();
}

function skipTrack() {
    if (!currentTrack()) return;
    skipped.push(queue[currentIndex]);
    nextTrack();
}

// Second pass: the skipped tracks become the queue
function goToSkipped() {
    queue = skipped;
    skipped = [];
    currentIndex = 0;
    saveSorter();
    showTrack();
}

function goBack() {
    if (queue.length === 0) return;
    currentIndex = currentIndex - 1;
    if (currentIndex < 0) {
        currentIndex = 0;
        if (isFinished) {
            isFinished = false;
            document.getElementById('sorting-ui').classList.remove('hidden');
            document.getElementById('finished-state').classList.remove('visible');
        }
        return;
    }
    const trackId = queue[currentIndex];
    takeTrackOutOfAllCrates(trackId);
    // if it had been skipped, un-skip it too, or it would come round again
    skipped = skipped.filter(id => id !== trackId);
    saveSorter();
    showCrateView();
    showTrack();
}

// Crate cards on the right: each one is a little crate of record spines that
// fills up as you sort, plus the last few tracks that went in.
const SPINES_PER_CRATE = 36;     // a "full" crate; more tracks than this just stay full
const TRACKS_SHOWN_PER_CRATE = 5;
let lastCrateCounts = null;      // crate id -> count, to spot which crate just grew

function showCrateView() {
    const crateView = document.getElementById("crate-view");
    crateView.innerHTML = "";
    // Runs before the empty-case early return below, so the export
    // buttons also update when the last track is un-sorted (e.g. undo).
    updateExportButton();

    const { tracksOfCrate } = crateIndex();
    const fullCrates = library.crates.filter(crate => tracksOfCrate.has(crate.id));
    const previousCounts = lastCrateCounts;
    lastCrateCounts = new Map(fullCrates.map(crate => [crate.id, tracksOfCrate.get(crate.id).length]));

    if (fullCrates.length === 0) {
        const empty = document.createElement("div");
        empty.className = "crate-empty";
        empty.innerHTML = '<div class="crate-box empty-box" aria-hidden="true"></div>' +
            '<p>your crates fill up here as you sort.</p>';
        crateView.appendChild(empty);
        return;
    }

    for (const crate of fullCrates) {
        const trackIds = tracksOfCrate.get(crate.id);
        const count = trackIds.length;
        // only bump crates that grew since the last draw (not on first load)
        const grew = previousCounts !== null && count > (previousCounts.get(crate.id) || 0);

        const card = document.createElement("div");
        card.className = "crate-card" + (grew ? " grew" : "");
        card.dataset.crateId = crate.id;
        card.style.setProperty("--crate-bg", crate.colour.bg);

        // heading: coloured name pill + count
        const head = document.createElement("div");
        head.className = "crate-head";
        const heading = document.createElement("h3");
        heading.textContent = crate.name;
        heading.style.background = crate.colour.bg;
        heading.style.color = crate.colour.text;
        const countEl = document.createElement("span");
        countEl.className = "crate-count";
        countEl.textContent = count;
        head.append(heading, countEl);
        card.appendChild(head);

        // the crate itself: one spine per track, up to SPINES_PER_CRATE
        const box = document.createElement("div");
        box.className = "crate-box";
        box.setAttribute("aria-hidden", "true");
        const spines = Math.min(count, SPINES_PER_CRATE);
        for (let i = 0; i < spines; i++) {
            const spine = document.createElement("span");
            spine.className = "spine" + (grew && i === spines - 1 ? " new" : "");
            // records aren't all the same height: vary it a little, the same way every time
            spine.style.height = (68 + (i * 37) % 30) + "%";
            box.appendChild(spine);
        }
        card.appendChild(box);

        // the most recent few tracks, newest first
        const list = document.createElement("ol");
        list.className = "crate-tracks";
        for (const trackId of trackIds.slice(-TRACKS_SHOWN_PER_CRATE).reverse()) {
            const track = findTrack(trackId);
            if (!track) continue;
            const item = document.createElement("li");
            item.textContent = `${track.title} - ${track.artist}`;
            list.appendChild(item);
        }
        card.appendChild(list);

        if (count > TRACKS_SHOWN_PER_CRATE) {
            const more = document.createElement("a");
            more.className = "crate-more";
            more.href = "library.html#crates";
            more.textContent = `+ ${count - TRACKS_SHOWN_PER_CRATE} more in the library`;
            card.appendChild(more);
        }

        crateView.appendChild(card);
    }
}

function showFinished() {
    isFinished = true;
    stopPreview();
    selectedBins = [];
    document.getElementById('next-btn').hidden = true;
    document.getElementById('progress-fill').style.width = '100%';
    document.getElementById('track-counter').textContent = queue.length + ' / ' + queue.length;

    const { cratesOfTrack, tracksOfCrate } = crateIndex();
    const tc = cratesOfTrack.size;
    const cc = tracksOfCrate.size;
    document.getElementById('finished-subtitle').textContent =
        `${tc} track${tc !== 1 ? 's' : ''} across ${cc} crate${cc !== 1 ? 's' : ''}`;

    document.getElementById('sorting-ui').classList.add('hidden');
    document.getElementById('finished-state').classList.add('visible');
}

function updateExportButton() {
    const hasSortedTracks = library.crateTracks.length > 0;
    document.getElementById('export-btn').disabled = !hasSortedTracks;
    document.getElementById('export-crates-btn').disabled = !hasSortedTracks;
}

/* ── Export XML ── */

// Absolute paths come from rekordbox; file imports only have relative ones
function hasAbsolutePath(track) {
    return !!track.location && (track.location.startsWith('/') || /^[A-Za-z]:/.test(track.location));
}

// [[crateName, [trackKey, ...]], ...] for every crate with at least one exportable track.
// `keyOf(track)` returns the TrackID to write, or nothing to leave the track out.
function buildCrates(keyOf) {
    const { tracksOfCrate } = crateIndex();
    const result = [];
    for (const crate of library.crates) {
        const keys = (tracksOfCrate.get(crate.id) || [])
            .map(findTrack)
            .filter(Boolean)
            .map(keyOf)
            .filter(Boolean);
        if (keys.length > 0) result.push([crate.name, keys]);
    }
    return result;
}

function buildAllocrateFolder(doc, crateEntries) {
    const folder = doc.createElement("NODE");
    folder.setAttribute("Type", "0");
    folder.setAttribute("Name", "Allocrate");
    folder.setAttribute("Count", String(crateEntries.length));

    for (const [binName, ids] of crateEntries) {
        const playlist = doc.createElement("NODE");
        playlist.setAttribute("Type", "1");
        playlist.setAttribute("Name", binName);
        playlist.setAttribute("KeyType", "0");
        playlist.setAttribute("Entries", String(ids.length));
        for (const id of ids) {
            const trackRef = doc.createElement("TRACK");
            trackRef.setAttribute("Key", id);
            playlist.appendChild(trackRef);
        }
        folder.appendChild(playlist);
    }
    return folder;
}

function findRootNode(doc) {
    for (const node of doc.getElementsByTagName("NODE")) {
        if (node.getAttribute("Type") === "0" && node.getAttribute("Name") === "ROOT") return node;
    }
    return null;
}

// Amend path — keep the user's COLLECTION and PLAYLISTS untouched, swap in our folder.
// Only tracks that came from rekordbox (so have a TrackID in it) can go in.
function buildAmendedDoc() {
    const crateEntries = buildCrates(track => track.rekordboxId);
    if (crateEntries.length === 0) return null;

    const doc = new DOMParser().parseFromString(originalXML, "application/xml");
    const rootNode = findRootNode(doc);
    if (!rootNode) return null;

    for (const child of Array.from(rootNode.children)) {
        if (child.getAttribute("Name") === "Allocrate") {
            rootNode.removeChild(child);
            break;
        }
    }

    rootNode.appendChild(buildAllocrateFolder(doc, crateEntries));
    return doc;
}

// Fresh path — no source XML (file imports, or it was too big to save),
// so build a whole document. Every owned track with a file path goes in,
// numbered 1, 2, 3... as rekordbox expects.
function buildFreshDoc() {
    const exportable = library.tracks.filter(t => t.status === 'owned' && t.location);
    const exportId = new Map(exportable.map((track, i) => [track.id, String(i + 1)]));
    const crateEntries = buildCrates(track => exportId.get(track.id));
    if (crateEntries.length === 0) return null;

    const template =
        '<DJ_PLAYLISTS Version="1.0.0">' +
        '<PRODUCT Name="Allocrate" Version="1.0" Company="Allocrate"/>' +
        '<COLLECTION Entries="0"></COLLECTION>' +
        '<PLAYLISTS><NODE Type="0" Name="ROOT" Count="0"></NODE></PLAYLISTS>' +
        '</DJ_PLAYLISTS>';
    const doc = new DOMParser().parseFromString(template, "application/xml");

    const collection = doc.getElementsByTagName("COLLECTION")[0];
    collection.setAttribute("Entries", String(exportable.length));

    for (const track of exportable) {
        const node = doc.createElement("TRACK");
        node.setAttribute("TrackID", exportId.get(track.id));
        node.setAttribute("Name", track.title || "");
        node.setAttribute("Artist", track.artist || "");
        if (track.bpm)  node.setAttribute("AverageBpm", track.bpm);
        if (track.key)  node.setAttribute("Tonality", track.key);
        if (track.year) node.setAttribute("Year", track.year);
        // rekordbox wants absolute paths as file:// URLs; relative ones are written as they are
        const location = hasAbsolutePath(track) ? encodeLocation(track.location) : track.location;
        node.setAttribute("Location", location);
        collection.appendChild(node);
    }

    const rootNode = findRootNode(doc);
    rootNode.setAttribute("Count", "1");
    rootNode.appendChild(buildAllocrateFolder(doc, crateEntries));
    return doc;
}

function exportXML() {
    const doc = originalXML ? buildAmendedDoc() : buildFreshDoc();
    if (!doc) {
        showImportStatus("nothing to export yet: none of your sorted tracks have a file", 5000);
        return;
    }

    // Chrome's serializer keeps the source declaration, Firefox drops it — add one only if missing
    let xmlString = new XMLSerializer().serializeToString(doc);
    if (!xmlString.startsWith('<?xml')) {
        xmlString = '<?xml version="1.0" encoding="UTF-8"?>\n' + xmlString;
    }

    const blob = new Blob([xmlString], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "allocrate-export.xml";
    a.click();
    URL.revokeObjectURL(url);

    const msg = document.getElementById("export-msg");
    msg.classList.add("visible");
    setTimeout(() => msg.classList.remove("visible"), 2000);
}

/* ── Crate export: M3U playlists + symlink script, bundled as one zip ── */

// The imported XML is saved under its own key, once per import (see library.js
// for why). If it's too big for storage it's skipped, and export builds a fresh document.
const XML_KEY = 'allocrate.originalXML';

function saveOriginalXML() {
    try {
        if (originalXML) localStorage.setItem(XML_KEY, originalXML);
        else localStorage.removeItem(XML_KEY);
    } catch (err) {
        try { localStorage.removeItem(XML_KEY); } catch (e) { /* storage blocked */ }
    }
}

function readSavedXML() {
    try {
        return localStorage.getItem(XML_KEY);
    } catch (err) {
        return null;
    }
}

// rekordbox stores "file://localhost/Users/me/Music/x.mp3" — turn it into a real path
function decodeLocation(raw) {
    if (!raw) return '';
    let p = String(raw);
    if (p.startsWith('file://localhost')) p = p.slice('file://localhost'.length);
    else if (p.startsWith('file://')) p = p.slice('file://'.length);
    try { p = decodeURIComponent(p); } catch (err) { /* malformed escape — keep raw */ }
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);   // "/C:/Users/..." -> "C:/Users/..."
    return p;
}

// The reverse of decodeLocation: "/Users/me/My Music/x.mp3" -> "file://localhost/Users/me/My%20Music/x.mp3"
function encodeLocation(path) {
    let p = path.replace(/\\/g, '/');
    if (/^[A-Za-z]:/.test(p)) p = '/' + p;   // "C:/Users/..." -> "/C:/Users/..."
    return 'file://localhost' + encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

// webkitRelativePath begins with the picked folder's own name; drop it so paths are
// relative to that folder, which is where the generated script expects to run
function relativeInsideRoot(file) {
    const rel = file.webkitRelativePath || '';
    if (!rel) return file.name;
    const parts = rel.split('/');
    return parts.length > 1 ? parts.slice(1).join('/') : rel;
}

function baseName(path) {
    const parts = String(path).split('/');
    return parts[parts.length - 1] || String(path);
}

// single-quote for /bin/sh, escaping any embedded single quote
function shQuote(str) {
    return "'" + String(str).replace(/'/g, "'\\''") + "'";
}

function safeFolderName(name) {
    const cleaned = String(name).replace(/[\/\\]/g, '-').replace(/^\.+/, '').trim();
    return cleaned || 'crate';
}

function uniqueName(used, base) {
    if (!used.has(base)) { used.add(base); return base; }
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext  = dot > 0 ? base.slice(dot) : '';
    let n = 2, candidate;
    do { candidate = stem + ' (' + n + ')' + ext; n++; } while (used.has(candidate));
    used.add(candidate);
    return candidate;
}

// [[crateName, [track, ...]], ...] for the zip export: owned tracks with a file path
function crateGroups() {
    const { tracksOfCrate } = crateIndex();
    const groups = [];
    for (const crate of library.crates) {
        const crateTracks = (tracksOfCrate.get(crate.id) || [])
            .map(findTrack)
            .filter(track => track && track.location);
        if (crateTracks.length > 0) groups.push([crate.name, crateTracks]);
    }
    return groups;
}

/* minimal stored-mode zip writer — avoids pulling in a zip dependency */

function crc32(bytes) {
    let table = crc32.table;
    if (!table) {
        table = crc32.table = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            table[i] = c >>> 0;
        }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function makeZip(entries) {
    const encoder = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;

    for (const entry of entries) {
        const nameBytes = encoder.encode(entry.name);
        const data = encoder.encode(entry.text);
        const crc = crc32(data);

        const local = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true);          // UTF-8 filenames
        lv.setUint16(8, 0, true);               // stored, no compression
        lv.setUint32(14, crc, true);
        lv.setUint32(18, data.length, true);
        lv.setUint32(22, data.length, true);
        lv.setUint16(26, nameBytes.length, true);
        local.set(nameBytes, 30);
        parts.push(local, data);

        const cd = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(cd.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, (3 << 8) | 20, true);   // made by unix, so the mode below is honoured
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, data.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint32(38, ((entry.exec ? 0o100755 : 0o100644) << 16) >>> 0, true);
        cv.setUint32(42, offset, true);
        cd.set(nameBytes, 46);
        central.push(cd);

        offset += local.length + data.length;
    }

    let centralSize = 0;
    for (const c of central) centralSize += c.length;

    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, central.length, true);
    ev.setUint16(10, central.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob(parts.concat(central, [end]), { type: 'application/zip' });
}

function buildM3U(binTracks) {
    const lines = ['#EXTM3U'];
    for (const track of binTracks) {
        if (!track.location) continue;
        lines.push('#EXTINF:-1,' + track.artist + ' - ' + track.title);
        lines.push(track.location);
    }
    return lines.join('\n') + '\n';
}

function buildShellScript(groups) {
    const lines = [
        '#!/bin/sh',
        '# Generated by Allocrate.',
        '# Creates one folder per crate, each filled with symlinks to your tracks.',
        '# Nothing is copied or moved — every entry points at your original file.',
        'set -e',
        'ROOT="$(cd "$(dirname "$0")" && pwd)"',
        'OUT="$ROOT/Allocrate"',
        ''
    ];
    let missing = 0;

    for (const [bin, binTracks] of groups) {
        const folder = safeFolderName(bin);
        lines.push('# ' + bin);
        lines.push('mkdir -p "$OUT"/' + shQuote(folder));
        const used = new Set();
        for (const track of binTracks) {
            if (!track.location) { missing++; continue; }
            const link = uniqueName(used, baseName(track.location));
            // relative paths resolve against the script's own directory
            const target = hasAbsolutePath(track)
                ? shQuote(track.location)
                : '"$ROOT"/' + shQuote(track.location);
            lines.push('ln -sfn ' + target + ' "$OUT"/' + shQuote(folder) + '/' + shQuote(link));
        }
        lines.push('');
    }

    if (missing > 0) lines.push('# ' + missing + ' track(s) had no file path and were skipped');
    lines.push('echo "Done — your crates are in $OUT"');
    return lines.join('\n') + '\n';
}

function buildReadme(groups) {
    const total = groups.reduce((n, g) => n + g[1].length, 0);
    const anyRelative = groups.some(([, groupTracks]) => groupTracks.some(t => !hasAbsolutePath(t)));
    const where = anyRelative
        ? 'the folder you imported'
        : 'anywhere (the paths inside are absolute)';
    return [
        'Allocrate — crate export',
        '========================',
        '',
        groups.length + ' crates, ' + total + ' track placements.',
        '',
        'create-folders.sh',
        '  Builds an "Allocrate" folder with one subfolder per crate, filled with',
        '  symlinks to your tracks. No audio is copied, so it uses almost no disk space.',
        '',
        '  Put this script in ' + where + ', then run:',
        '      sh create-folders.sh',
        '',
        '*.m3u8',
        '  One playlist per crate. Drag them into rekordbox, Serato, Traktor, VirtualDJ',
        '  or any player that reads m3u.',
        (anyRelative
            ? '  These use relative paths, so keep them in the folder you imported.'
            : '  These use absolute paths, so they work from anywhere.'),
        ''
    ].join('\n');
}

function exportCrates() {
    const groups = crateGroups();
    if (groups.length === 0) {
        showImportStatus("nothing to export yet: none of your sorted tracks have a file", 5000);
        return;
    }

    const entries = [
        { name: 'README.txt', text: buildReadme(groups) },
        { name: 'create-folders.sh', text: buildShellScript(groups), exec: true }
    ];

    const usedNames = new Set(entries.map(e => e.name));
    for (const [bin, binTracks] of groups) {
        const fileName = uniqueName(usedNames, safeFolderName(bin) + '.m3u8');
        entries.push({ name: fileName, text: buildM3U(binTracks) });
    }

    const url = URL.createObjectURL(makeZip(entries));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'allocrate-crates.zip';
    a.click();
    URL.revokeObjectURL(url);

    const msg = document.getElementById('export-msg');
    msg.classList.add('visible');
    setTimeout(() => msg.classList.remove('visible'), 2000);
}


function toggleMode() {
    multiMode = !multiMode;
    selectedBins = [];
    saveSorter();
    document.getElementById('mode-toggle').classList.toggle('active', multiMode);
    document.getElementById('next-btn').hidden = true;
    renderBins();
}

// The bins on screen: the switched-on preset groups, then your own crates
function getActiveBins() {
    const seen = new Set();
    const result = [];
    for (const key of Object.keys(presets)) {
        if (!activePresets.has(key)) continue;
        for (const bin of presets[key]) {
            if (!seen.has(bin.name)) {
                seen.add(bin.name);
                result.push(bin);
            }
        }
    }
    for (const bin of customBins()) {
        if (!seen.has(bin.name)) {
            seen.add(bin.name);
            result.push(bin);
        }
    }
    return result;
}

// Your own crates, shaped like preset bins ({ name, bg, text, shadow })
function customBins() {
    return library.crates
        .filter(crate => crate.group === 'custom')
        .map(crate => ({ name: crate.name, bg: crate.colour.bg, text: crate.colour.text, shadow: crate.colour.shadow }));
}

function findBinData(name) {
    for (const binList of Object.values(presets)) {
        const found = binList.find(b => b.name === name);
        if (found) return found;
    }
    return customBins().find(b => b.name === name) || null;
}

function renderPresetPills() {
    const container = document.getElementById('preset-pills');
    container.innerHTML = '';
    for (const key of Object.keys(presets)) {
        const pill = document.createElement('button');
        pill.textContent = key;
        pill.className = 'preset-pill' + (activePresets.has(key) ? ' active' : '');
        pill.onclick = () => togglePreset(key);
        container.appendChild(pill);
    }
}

function togglePreset(key) {
    if (activePresets.has(key)) {
        activePresets.delete(key);
    } else {
        activePresets.add(key);
    }
    saveSorter();
    renderPresetPills();
    renderBins();
}

function renderBins() {
    const container = document.getElementById("bin-buttons");
    container.innerHTML = "";
    const bins = getActiveBins();
    for (let i = 0; i < bins.length; i++) {
        const bin = bins[i];
        const button = document.createElement("button");
        button.textContent = bin.name;
        button.dataset.bin = bin.name;   // lets the fly animation find it

        // Tell screen readers which key picks this bin (not shown on screen)
        const key = SHORTCUT_KEYS[i];
        if (key) button.setAttribute("aria-keyshortcuts", key);
        button.style.setProperty("--bg", bin.bg);
        button.style.setProperty("--sh", bin.shadow);
        button.style.color = bin.text;
        if (multiMode && selectedBins.includes(bin.name)) {
            button.classList.add('bin-selected');
        }
        button.onclick = () => selectBin(bin.name);
        container.appendChild(button);
    }
}

// ── Keyboard shortcuts ──
// Bin buttons get keys in this order: 1–9, then 0, then a–z.
// That's 36 bins, which is more than anyone will have on screen at once.
const SHORTCUT_KEYS = '1234567890abcdefghijklmnopqrstuvwxyz'.split('');

function isTypingInAField(target) {
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function handleShortcut(event) {
    // Leave browser shortcuts like Cmd+R or Ctrl+F alone
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // Typing a bin name shouldn't sort tracks
    if (isTypingInAField(event.target)) return;
    // Nothing to sort yet (still on the landing screen)
    if (queue.length === 0) return;

    const key = event.key.toLowerCase();

    // Undo works on the finished screen too, like the "undo last" button
    if (key === 'backspace') {
        event.preventDefault(); // some browsers use Backspace for "go back a page"
        goBack();
        return;
    }

    if (isFinished) return;

    if (key === ' ') {
        // preventDefault stops the page scrolling, and stops a focused
        // button from also being "clicked" by the space bar
        event.preventDefault();
        skipTrack();
        return;
    }

    if (key === 'enter' && multiMode && selectedBins.length > 0) {
        event.preventDefault();
        confirmMultiSelection();
        return;
    }

    const binIndex = SHORTCUT_KEYS.indexOf(key);
    const bins = getActiveBins();
    if (binIndex !== -1 && binIndex < bins.length) {
        event.preventDefault();
        flashBinButton(binIndex);
        selectBin(bins[binIndex].name);
    }
}

// Briefly show the pressed-down look on a bin button, so a key press
// feels the same as a tap
function flashBinButton(index) {
    const button = document.getElementById('bin-buttons').children[index];
    if (!button) return;
    button.classList.add('key-pressed');
    setTimeout(() => button.classList.remove('key-pressed'), 120);
}

document.addEventListener('keydown', handleShortcut);

// "new bin name" box: makes a custom crate straight away, so it sticks around
// even before anything is sorted into it
function addBin() {
    const input = document.getElementById("new-bin-name");
    const name = input.value.trim();
    if (name === "") return;

    if (!findBinData(name)) {
        ensureCrate(name, nextBinColour(), 'custom');
        saveLibrarySoon();
    }
    renderBins();
    input.value = "";
}

function dismissLanding() {
    const landing = document.getElementById('landing');
    if (!landing) return;
    landing.classList.add('fade-out');
    setTimeout(() => landing.remove(), 400);
}

function toggleMoreInfo() {
    moreInfoOpen = !moreInfoOpen;
    renderTrackDetails();
}

function renderTrackDetails() {
    const details = document.getElementById('track-details');
    const btn = document.getElementById('more-info-btn');
    const track = currentTrack();
    if (!track) return;

    const rows = [
        ['bpm',  track.bpm],
        ['key',  track.key],
        ['year', track.year]
    ].filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '');

    // nothing worth expanding into — hide the toggle entirely
    btn.hidden = rows.length === 0;

    details.innerHTML = '';
    if (!moreInfoOpen || rows.length === 0) {
        details.classList.remove('open');
        btn.textContent = 'more info';
        return;
    }

    for (const [label, value] of rows) {
        const row = document.createElement('div');
        row.className = 'detail-row';

        const labelEl = document.createElement('span');
        labelEl.className = 'detail-label';
        labelEl.textContent = label;

        const valueEl = document.createElement('span');
        valueEl.className = 'detail-value';
        valueEl.textContent = value;

        row.appendChild(labelEl);
        row.appendChild(valueEl);
        details.appendChild(row);
    }

    details.classList.add('open');
    btn.textContent = 'less info';
}

// Pressing Enter in the "new bin name" box adds the bin
document.getElementById('new-bin-name').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') addBin();
});

// If another tab changes the library (say IDEngine adds wanted tracks),
// redraw with the new version and queue up anything new in the inbox
document.addEventListener('librarychanged', () => {
    if (queue.length === 0) return;   // still on the landing screen
    addNewInboxTracksToQueue();
    renderBins();
    showCrateView();
    if (!isFinished && currentTrack()) showTrack();
});

// ── Start-up ──
originalXML = readSavedXML();
document.getElementById('mode-toggle').classList.toggle('active', multiMode);
setUpDropZone();
renderPresetPills();
renderBins();
showCrateView();