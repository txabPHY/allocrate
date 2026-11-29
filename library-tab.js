// ── The library tab ──
// Lists every track in the library (library.js) with views, a search box,
// search links, and a way to add tracks by hand.

const VIEWS = [
    { key: 'all',    label: 'all' },
    { key: 'inbox',  label: 'inbox' },
    { key: 'recent', label: 'recently added' },
    { key: 'owned',  label: 'owned' },
    { key: 'wanted', label: 'wanted' },
    { key: 'crates', label: 'by crate' },
];

// Long lists are drawn in pages, so 10,000 tracks don't freeze the page
const PAGE_SIZE = 100;

// The view lives in the address (library.html#wanted), so it survives a
// refresh and other pages can link straight to it
let currentView = viewFromAddress();
let searchText = '';
let shownCount = PAGE_SIZE;
let addStatus = 'wanted';      // what "add" creates: wanted or owned
let flashTrackId = null;       // a just-added track to highlight once

function viewFromAddress() {
    const key = location.hash.slice(1);
    return VIEWS.some(view => view.key === key) ? key : 'all';
}

// ── Working out what to show ──

function byArtistThenTitle(a, b) {
    return a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' })
        || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
}

function matchesSearch(track) {
    if (!searchText) return true;
    return normalise(track.artist + ' ' + track.title).includes(searchText);
}

// "today", "yesterday", or a date like "3 Nov"
function dayLabel(timestamp) {
    const day = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (day.toDateString() === today.toDateString()) return 'today';
    if (day.toDateString() === yesterday.toDateString()) return 'yesterday';
    const sameYear = day.getFullYear() === today.getFullYear();
    return day.toLocaleDateString(undefined, sameYear
        ? { day: 'numeric', month: 'short' }
        : { day: 'numeric', month: 'short', year: 'numeric' });
}

// A view is a flat list of items: either { heading } or { track }.
// Headings are how "by crate" and "recently added" are grouped.
function itemsForView(view, index) {
    const tracks = library.tracks.filter(matchesSearch);
    const inInbox = track => !index.cratesOfTrack.has(track.id);

    if (view === 'inbox')  return tracks.filter(inInbox).sort(byArtistThenTitle).map(track => ({ track }));
    if (view === 'owned')  return tracks.filter(t => t.status === 'owned').sort(byArtistThenTitle).map(track => ({ track }));
    if (view === 'wanted') return tracks.filter(t => t.status === 'wanted').sort(byArtistThenTitle).map(track => ({ track }));

    if (view === 'recent') {
        const items = [];
        let lastLabel = null;
        for (const track of tracks.sort((a, b) => b.addedAt - a.addedAt)) {
            const label = dayLabel(track.addedAt);
            if (label !== lastLabel) {
                items.push({ heading: label });
                lastLabel = label;
            }
            items.push({ track });
        }
        return items;
    }

    if (view === 'crates') {
        const items = [];
        const wanted = new Set(tracks.map(t => t.id));
        for (const crate of library.crates) {
            const crateTracks = (index.tracksOfCrate.get(crate.id) || [])
                .filter(id => wanted.has(id))
                .map(findTrack)
                .filter(Boolean)
                .sort(byArtistThenTitle);
            if (crateTracks.length === 0) continue;
            items.push({ heading: crate.name, crate: crate, count: crateTracks.length });
            for (const track of crateTracks) items.push({ track });
        }
        const loose = tracks.filter(inInbox).sort(byArtistThenTitle);
        if (loose.length > 0) {
            items.push({ heading: 'not in a crate yet', count: loose.length });
            for (const track of loose) items.push({ track });
        }
        return items;
    }

    return tracks.sort(byArtistThenTitle).map(track => ({ track }));   // 'all'
}

// ── Drawing ──

function render() {
    const index = crateIndex();
    const total = library.tracks.length;

    document.getElementById('lib-empty').hidden = total > 0;
    document.querySelector('.lib-main').classList.toggle('is-empty', total === 0);

    renderStats(index);
    renderViewPills(index);

    const items = itemsForView(currentView, index);
    const list = document.getElementById('lib-list');
    list.innerHTML = '';

    if (total > 0 && items.length === 0) {
        const none = document.createElement('p');
        none.className = 'lib-none';
        none.textContent = searchText
            ? `nothing matches "${document.getElementById('lib-search').value.trim()}".`
            : emptyViewMessage(currentView);
        list.appendChild(none);
    }

    for (const item of items.slice(0, shownCount)) {
        list.appendChild(item.track ? trackRow(item.track, index) : groupHeading(item));
    }

    const more = document.getElementById('lib-more');
    const left = items.length - shownCount;
    more.hidden = left <= 0;
    more.textContent = `show more (${left} left)`;

    if (flashTrackId) {
        const row = list.querySelector(`[data-id="${flashTrackId}"]`);
        if (row) {
            row.classList.add('flash');
            row.scrollIntoView({ block: 'nearest' });
        }
        flashTrackId = null;
    }
}

function emptyViewMessage(view) {
    if (view === 'inbox')  return 'your inbox is empty. everything is in a crate.';
    if (view === 'wanted') return 'no wanted tracks. add one above, or send a tracklist from IDEngine.';
    if (view === 'owned')  return 'no owned tracks yet. import some on allocrate.';
    if (view === 'crates') return 'no crates yet. sort some tracks on allocrate.';
    return 'nothing here yet.';
}

function renderStats(index) {
    const tracks = library.tracks;
    if (tracks.length === 0) {
        document.getElementById('lib-stats').textContent = '';
        return;
    }
    const owned = tracks.filter(t => t.status === 'owned').length;
    const inbox = tracks.filter(t => !index.cratesOfTrack.has(t.id)).length;
    document.getElementById('lib-stats').textContent = [
        plural(tracks.length, 'track'),
        `${owned} owned`,
        `${tracks.length - owned} wanted`,
        `${inbox} in your inbox`,
        plural(index.tracksOfCrate.size, 'crate'),
    ].join(' · ');
}

function renderViewPills(index) {
    const counts = {
        all: library.tracks.length,
        inbox: library.tracks.filter(t => !index.cratesOfTrack.has(t.id)).length,
        owned: library.tracks.filter(t => t.status === 'owned').length,
        wanted: library.tracks.filter(t => t.status === 'wanted').length,
    };
    const container = document.getElementById('lib-views');
    container.innerHTML = '';
    for (const view of VIEWS) {
        const pill = document.createElement('button');
        pill.className = 'preset-pill' + (view.key === currentView ? ' active' : '');
        pill.setAttribute('role', 'tab');
        pill.setAttribute('aria-selected', view.key === currentView ? 'true' : 'false');
        pill.textContent = view.label;
        if (counts[view.key] !== undefined) {
            const count = document.createElement('span');
            count.className = 'pill-count';
            count.textContent = counts[view.key];
            pill.appendChild(count);
        }
        pill.onclick = () => chooseView(view.key);
        container.appendChild(pill);
    }
}

function groupHeading(item) {
    const heading = document.createElement('h3');
    heading.className = 'lib-group';
    const label = document.createElement('span');
    label.className = 'lib-group-label';
    label.textContent = item.heading;
    if (item.crate) {
        label.classList.add('crate-pill');
        label.style.background = item.crate.colour.bg;
        label.style.color = item.crate.colour.text;
    }
    heading.appendChild(label);
    if (item.count !== undefined) {
        const count = document.createElement('span');
        count.className = 'lib-group-count';
        count.textContent = item.count;
        heading.appendChild(count);
    }
    return heading;
}

function trackRow(track, index) {
    const row = document.createElement('div');
    row.className = 'lib-row';
    row.dataset.id = track.id;

    // title + artist
    const text = document.createElement('div');
    text.className = 'lib-row-text';
    const title = document.createElement('p');
    title.className = 'lib-title';
    title.textContent = track.title;
    const artist = document.createElement('p');
    artist.className = 'lib-artist';
    artist.textContent = track.artist;
    text.append(title, artist);

    // status badge (tap to switch) + the crates it's in
    const tags = document.createElement('div');
    tags.className = 'lib-tags';
    const status = document.createElement('button');
    status.className = 'status-badge ' + track.status;
    status.textContent = track.status;
    status.title = track.status === 'wanted' ? 'got it? tap to mark as owned' : 'tap to mark as wanted';
    status.dataset.action = 'toggle-status';
    tags.appendChild(status);
    for (const crateId of index.cratesOfTrack.get(track.id) || []) {
        const crate = findCrate(crateId);
        if (!crate) continue;
        const chip = document.createElement('span');
        chip.className = 'crate-chip';
        chip.style.setProperty('--chip', crate.colour.bg);
        chip.textContent = crate.name;
        tags.appendChild(chip);
    }

    // search links
    const links = document.createElement('div');
    links.className = 'lib-links';
    for (const link of searchLinksFor(track.artist, track.title)) {
        const a = document.createElement('a');
        a.href = link.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = link.name;
        links.appendChild(a);
    }

    // remove, with a "sure?" step
    const remove = document.createElement('div');
    remove.className = 'lib-remove';
    remove.innerHTML =
        '<button class="lib-remove-btn" data-action="ask-remove" aria-label="remove from library" title="remove from library">×</button>' +
        '<span class="lib-remove-confirm">remove? ' +
        '<button class="text-btn danger" data-action="remove">yes</button> · ' +
        '<button class="text-btn" data-action="cancel-remove">no</button></span>';

    row.append(text, tags, links, remove);
    return row;
}

// ── Doing things ──

function chooseView(key) {
    currentView = key;
    shownCount = PAGE_SIZE;
    history.replaceState(null, '', '#' + key);
    render();
}

function showMore() {
    shownCount += PAGE_SIZE;
    render();
}

// One click handler for every row, using data-action on the buttons
document.getElementById('lib-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const row = button.closest('.lib-row');
    const trackId = row.dataset.id;
    const action = button.dataset.action;

    if (action === 'toggle-status') {
        const track = findTrack(trackId);
        setTrackStatus(trackId, track.status === 'wanted' ? 'owned' : 'wanted');
        saveLibrarySoon();
        render();
    } else if (action === 'ask-remove') {
        row.classList.add('confirming');
    } else if (action === 'cancel-remove') {
        row.classList.remove('confirming');
    } else if (action === 'remove') {
        removeTrack(trackId);
        saveLibrarySoon();
        render();
    }
});

// Search as you type, waiting a moment so big libraries stay smooth
let searchTimer = null;
document.getElementById('lib-search').addEventListener('input', (event) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        searchText = normalise(event.target.value);
        shownCount = PAGE_SIZE;
        render();
    }, 120);
});

function chooseAddStatus(status) {
    addStatus = status;
    for (const pill of document.querySelectorAll('.lib-add-status [data-status]')) {
        const on = pill.dataset.status === status;
        pill.classList.toggle('active', on);
        pill.setAttribute('aria-checked', on ? 'true' : 'false');
    }
}

// "Artist - Title" (spaced hyphen, or an en/em dash) → a new track
function addByHand(event) {
    event.preventDefault();
    const input = document.getElementById('lib-add-input');
    const message = document.getElementById('lib-add-msg');
    const text = input.value.trim();
    if (!text) return;

    const parts = text.match(/^(.+?)\s+[-–—]\s+(.+)$/) || text.match(/^(.+?)\s*[–—]\s*(.+)$/);
    if (!parts) {
        message.textContent = 'write it as Artist - Title, with spaces around the dash.';
        message.className = 'lib-add-msg error';
        return;
    }

    const result = addTrack({
        artist: parts[1],
        title: parts[2],
        status: addStatus,
        ownedVia: addStatus === 'owned' ? 'manual' : null,
        addedVia: 'manual',
    });
    saveLibrarySoon();

    message.className = 'lib-add-msg';
    message.textContent = result.isNew
        ? `added ${result.track.artist} - ${result.track.title}.`
        : `already in your library, as ${result.track.status}.`;
    input.value = '';
    flashTrackId = result.track.id;

    // show the new track at the top, where it's easy to spot
    document.getElementById('lib-search').value = '';
    searchText = '';
    if (result.isNew) chooseView('recent'); else render();
}

// Another tab changed the library (library.js reloads it): redraw
document.addEventListener('librarychanged', render);
// The address changed by hand or with back/forward
window.addEventListener('hashchange', () => {
    currentView = viewFromAddress();
    shownCount = PAGE_SIZE;
    render();
});

render();
