// ── The library ──
// One list of every track you care about, owned or wanted, plus your crates.
// Every page (sorter, IDEngine, library tab) loads this file, so they all
// read and write the same library, kept in this browser's localStorage.
//
// Shape (mirrors the planned Supabase tables in CLAUDE.md):
//
//   library.tracks       [{ id, artist, title, matchKey, status, ownedVia, addedVia,
//                           addedAt, rekordboxId, location, bpm, key, year }]
//                          status:   'owned' | 'wanted'
//                          ownedVia: 'rekordbox' | 'file' | 'manual' | null (wanted)
//                          addedVia: where it first came from, including 'tracklist'
//   library.crates       [{ id, name, colour: { bg, text, shadow }, group }]
//                          group: 'mood' | 'timing' | 'genre' | 'custom'
//   library.crateTracks  [{ crateId, trackId }]   which track is in which crate
//   library.sorter       where the sorter is up to (see app.js)
//   library.settings     sorter preferences: activePresets, multiMode, customBinCount
//
// A track in no crate is in the "inbox".

const LIBRARY_KEY = 'allocrate.library';
const LIBRARY_VERSION = 2;          // 1 was the stage 2 "session" save
const OLD_SESSION_KEY = 'allocrate.session';

let library = emptyLibrary();
let librarySaveTimer = null;
let lastSaveFailed = false;

function emptyLibrary() {
    return {
        version: LIBRARY_VERSION,
        savedAt: null,
        tracks: [],
        crates: [],
        crateTracks: [],
        sorter: { queue: [], index: 0, skipped: [] },
        settings: { activePresets: ['mood'], multiMode: false, customBinCount: 0 },
    };
}

// ── ids ──

function newId() {
    // crypto.randomUUID only exists on https:// and localhost, so keep a fallback
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ── matchKey: how we tell two listings are the same track ──
// "Bicep feat. Clara La San - Saku (Original Mix)" and
// "Clara La San & Bicep - Saku" both become "bicep clara la san - saku".

// Splits "A & B feat. C" into ["A", "B", "C"]
const ARTIST_JOINERS = /\s*(?:,|&|\+|\/|;|\band\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bx\b|\bvs\.?)\s*/i;
// "feat. Someone" inside a title, with or without brackets around it
const FEAT_IN_TITLE = /[\(\[]?\s*\b(?:feat\.?|ft\.?|featuring)\s+([^\)\]]+?)\s*(?:[\)\]]|$)/i;
// "(Original Mix)", "[Original]", "- Original Mix", "(Original Version)"
const ORIGINAL_MIX = /\s*(?:[\(\[]\s*original(?:\s+(?:mix|version))?\s*[\)\]]|-\s*original\s+(?:mix|version)\s*$)/gi;

// lowercase, strip accents and punctuation, squash spaces
function normalise(text) {
    return String(text || '')
        .normalize('NFKD').replace(/[̀-ͯ]/g, '')   // é -> e
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9 ]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function makeMatchKey(artist, title) {
    let artistText = String(artist || '');
    let titleText = String(title || '');

    // move "feat. X" out of the title and into the artists
    const feat = titleText.match(FEAT_IN_TITLE);
    if (feat) {
        titleText = titleText.replace(feat[0], ' ');
        artistText += ' & ' + feat[1];
    }
    titleText = titleText.replace(ORIGINAL_MIX, '');

    // sort the artists so "A & B" and "B & A" match
    const artists = artistText.split(ARTIST_JOINERS)
        .map(normalise)
        .filter(name => name && name !== 'unknown');
    const uniqueArtists = [...new Set(artists)].sort();

    return uniqueArtists.join(' ') + ' - ' + normalise(titleText);
}

// ── Looking things up ──

function findTrack(id) {
    return library.tracks.find(t => t.id === id) || null;
}

// matchKey -> track, so big imports don't search the whole library per track.
// Set back to null whenever the track list is replaced; rebuilt on next use.
let tracksByMatchKey = null;

function findTrackByMatchKey(matchKey) {
    if (!tracksByMatchKey) {
        tracksByMatchKey = new Map();
        for (const track of library.tracks) {
            if (!tracksByMatchKey.has(track.matchKey)) tracksByMatchKey.set(track.matchKey, track);
        }
    }
    return tracksByMatchKey.get(matchKey) || null;
}

function findCrate(id) {
    return library.crates.find(c => c.id === id) || null;
}

function findCrateByName(name) {
    return library.crates.find(c => c.name === name) || null;
}

// Lookups like "which crates is this track in" would be slow if we searched
// crateTracks every time, so build both directions once and reuse them.
function crateIndex() {
    const cratesOfTrack = new Map();   // trackId -> [crateId, ...]
    const tracksOfCrate = new Map();   // crateId -> [trackId, ...]
    for (const link of library.crateTracks) {
        if (!cratesOfTrack.has(link.trackId)) cratesOfTrack.set(link.trackId, []);
        cratesOfTrack.get(link.trackId).push(link.crateId);
        if (!tracksOfCrate.has(link.crateId)) tracksOfCrate.set(link.crateId, []);
        tracksOfCrate.get(link.crateId).push(link.trackId);
    }
    return { cratesOfTrack, tracksOfCrate };
}

function cratesForTrack(trackId) {
    return library.crateTracks
        .filter(link => link.trackId === trackId)
        .map(link => findCrate(link.crateId))
        .filter(Boolean);
}

function inboxTracks() {
    const { cratesOfTrack } = crateIndex();
    return library.tracks.filter(t => !cratesOfTrack.has(t.id));
}

// ── Adding and changing tracks ──

// Adds a track, or merges it into the one already there with the same matchKey.
// Returns { track, isNew }.
function addTrack(fields) {
    const artist = (fields.artist || '').trim() || 'Unknown';
    const title = (fields.title || '').trim() || 'Untitled';
    const matchKey = makeMatchKey(artist, title);
    const existing = findTrackByMatchKey(matchKey);

    if (existing) {
        mergeInto(existing, fields);
        return { track: existing, isNew: false };
    }

    const track = {
        id: newId(),
        artist: artist,
        title: title,
        matchKey: matchKey,
        status: fields.status || 'wanted',
        ownedVia: fields.status === 'owned' ? (fields.ownedVia || 'manual') : null,
        addedVia: fields.addedVia || fields.ownedVia || 'manual',
        addedAt: Date.now(),
        rekordboxId: fields.rekordboxId || undefined,
        location: fields.location || undefined,
        bpm: fields.bpm || undefined,
        key: fields.key || undefined,
        year: fields.year || undefined,
    };
    library.tracks.push(track);
    findTrackByMatchKey(matchKey);           // make sure the map exists...
    tracksByMatchKey.set(matchKey, track);   // ...then add the new track to it
    return { track: track, isNew: true };
}

// A repeat sighting fills in anything we didn't know yet. If a wanted track
// turns up in an import of files you own, it becomes owned (keeping its crates).
function mergeInto(track, fields) {
    if (fields.status === 'owned' && track.status !== 'owned') {
        track.status = 'owned';
        track.ownedVia = fields.ownedVia || 'manual';
    }
    // For rekordbox, the newest import wins: TrackIDs can change between exports
    if (fields.rekordboxId && (fields.ownedVia === 'rekordbox' || !track.rekordboxId)) {
        track.rekordboxId = fields.rekordboxId;
        track.location = fields.location || track.location;
        track.ownedVia = 'rekordbox';
    }
    for (const field of ['location', 'bpm', 'key', 'year']) {
        if (!track[field] && fields[field]) track[field] = fields[field];
    }
}

function removeTrack(trackId) {
    library.tracks = library.tracks.filter(t => t.id !== trackId);
    tracksByMatchKey = null;
    library.crateTracks = library.crateTracks.filter(link => link.trackId !== trackId);
}

function setTrackStatus(trackId, status) {
    const track = findTrack(trackId);
    if (!track) return;
    track.status = status;
    track.ownedVia = status === 'owned' ? (track.ownedVia || 'manual') : null;
}

// ── Crates ──

// Finds the crate with this name, or creates it with the given colour
function ensureCrate(name, colour, group) {
    const existing = findCrateByName(name);
    if (existing) return existing;
    const crate = {
        id: newId(),
        name: name,
        colour: { bg: colour.bg, text: colour.text, shadow: colour.shadow },
        group: group || 'custom',
    };
    library.crates.push(crate);
    return crate;
}

function putTrackInCrate(trackId, crateId) {
    const already = library.crateTracks.some(l => l.trackId === trackId && l.crateId === crateId);
    if (!already) library.crateTracks.push({ crateId: crateId, trackId: trackId });
}

function takeTrackOutOfAllCrates(trackId) {
    library.crateTracks = library.crateTracks.filter(link => link.trackId !== trackId);
}

// "1 track", "2 tracks"
function plural(count, word) {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// ── Search links ──

const SEARCH_LINKS = [
    { name: 'spotify',  url: q => 'https://open.spotify.com/search/' + q },
    { name: 'apple',    url: q => 'https://music.apple.com/search?term=' + q },
    { name: 'youtube',  url: q => 'https://www.youtube.com/results?search_query=' + q },
    { name: 'bandcamp', url: q => 'https://bandcamp.com/search?q=' + q },
    { name: 'discogs',  url: q => 'https://www.discogs.com/search/?type=all&q=' + q },
    { name: 'beatport', url: q => 'https://www.beatport.com/search?q=' + q },
    { name: 'google',   url: q => 'https://www.google.com/search?q=' + q },
];

// Drops "(Original Mix)"-style brackets so searches find more
function searchQueryFor(artist, title) {
    const cleanTitle = String(title).replace(/\s*[\(\[][^\)\]]*[\)\]]\s*$/, '').trim() || title;
    return /^unknown$/i.test(artist) ? cleanTitle : artist + ' ' + cleanTitle;
}

function searchLinksFor(artist, title) {
    const query = encodeURIComponent(searchQueryFor(artist, title));
    return SEARCH_LINKS.map(site => ({ name: site.name, url: site.url(query) }));
}

// ── Saving and loading ──
// Every read and write is in try/catch: storage can be full, blocked, or
// disabled in private browsing, and the app must keep working regardless.

function saveLibrarySoon() {
    clearTimeout(librarySaveTimer);
    librarySaveTimer = setTimeout(saveLibraryNow, 300);
}

function saveLibraryNow() {
    clearTimeout(librarySaveTimer);
    librarySaveTimer = null;
    library.savedAt = Date.now();
    try {
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
        lastSaveFailed = false;
    } catch (err) {
        lastSaveFailed = true;   // usually "quota exceeded" (~5 MB per site)
    }
    document.dispatchEvent(new CustomEvent('librarysaved', { detail: { failed: lastSaveFailed } }));
}

function readLibraryFromStorage() {
    try {
        const raw = localStorage.getItem(LIBRARY_KEY);
        if (!raw) return null;
        const data = JSON.parse(raw);
        const looksRight = data && data.version === LIBRARY_VERSION
            && Array.isArray(data.tracks) && Array.isArray(data.crates) && Array.isArray(data.crateTracks);
        if (!looksRight) return null;
        // fill in anything missing, so older or partial saves still load
        const blank = emptyLibrary();
        data.sorter = Object.assign(blank.sorter, data.sorter);
        data.settings = Object.assign(blank.settings, data.settings);
        return data;
    } catch (err) {
        return null;   // blocked storage or damaged JSON
    }
}

function loadLibrary() {
    library = readLibraryFromStorage() || emptyLibrary();
    tracksByMatchKey = null;
    // The stage 2 session format can't be read any more, so tidy it away
    try { localStorage.removeItem(OLD_SESSION_KEY); } catch (err) { /* ignore */ }
}

function clearLibrary() {
    clearTimeout(librarySaveTimer);
    librarySaveTimer = null;
    library = emptyLibrary();
    tracksByMatchKey = null;
    try {
        localStorage.removeItem(LIBRARY_KEY);
        localStorage.removeItem('allocrate.originalXML');
    } catch (err) { /* nothing to clear */ }
}

// Save straight away if the tab closes while a save is waiting
window.addEventListener('pagehide', () => {
    if (librarySaveTimer) saveLibraryNow();
});

// If another tab (say, IDEngine) changes the library, pick up its version,
// so this tab's next save doesn't overwrite what the other tab added.
// Pages listen for the 'librarychanged' event to redraw.
window.addEventListener('storage', (event) => {
    if (event.key !== LIBRARY_KEY) return;
    library = readLibraryFromStorage() || emptyLibrary();
    tracksByMatchKey = null;
    document.dispatchEvent(new CustomEvent('librarychanged'));
});

loadLibrary();
