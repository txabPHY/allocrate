# Allocrate — Project Context

## What it is
A web app for DJs to quickly sort their music library into custom bins/crates.
The core loop: tracks load one by one, user taps a coloured bin button to assign it, crate view updates live on the right. Built in vanilla HTML, CSS, and JavaScript — no frameworks, no build tools, static files only.

## Working rules
- Never push to GitHub, never touch `main`, never delete files without asking.
- Keep it vanilla HTML, CSS and JS. No build tools, no npm, no frameworks. Ask before adding any dependency (CDN scripts included).
- Commit after each stage with a clear message, then stop and give a short summary so the diff can be reviewed.
- Test by running `python3 -m http.server` and checking in the browser, not by opening files directly (the live site is HTTPS, and some features behave differently on `file://`).
- Keep this file up to date: update "What's working" and tick off "Next steps" as things are finished.
- The owner is learning to code: keep code readable, use plain names, and add short comments where something isn't obvious.

## Stack
Three tabs, shared `style.css`. The page titles are the nav: "allocrate", "IDEngine" and "library" sit side by side at heading size (smaller below 800px so all three fit on a phone), with the current one underlined. Deployed at https://allocrate.app/ from the GitHub repo via `CNAME`.
- `library.js` — the shared library: data model, `makeMatchKey`, dedupe (`addTrack`), crates, search links, and saving to localStorage. Loaded by every page before its own script
- `index.html` / `app.js` — the sorter: importing, tap-to-sort, exporting
- `idengine.html` / `idengine.js` — OCR a tracklist photo into search links, then send picked tracks to the library as wanted
- `library.html` / `library-tab.js` — the library tab: every track, views, search, search links, add by hand
- `style.css` — warm white background (#FAF9F5), coloured gradient bin buttons with Duolingo-style press effect, responsive two-column grid (stacks below 800px)
- `shared.js` — code every page loads: help popup tap-toggle and the feedback mailto (`FEEDBACK_EMAIL` lives at the top)
- `session.js` — the sorter's "welcome back." landing card and the "saved in this browser · clear" line; loaded after `app.js` and uses its functions
- `motion.js` — decoration only: confetti when everything's sorted (`celebrate`). Skipped under `prefers-reduced-motion`
- `sample.xml` — a tiny rekordbox export for testing imports

Visual basics: system UI font for text (the nav wordmark keeps plain `sans-serif`), white cards with a shared soft shadow (`--card-shadow`), bin buttons lift 1px on hover. No dark mode, because the warm white base is fixed.

No backend, no npm. The only external scripts are CDN libraries (jsmediatags, Tesseract.js). Keep it that way unless there's a strong reason not to.

## What's working
- Landing screen — shown on load, fades out after an import or "continue"; has logo, the import button with its "choose a folder · or drop anything here" hint, and the "import → sort → export" label row. When the library has tracks, the "welcome back." card replaces them (see below)
- Help button — fixed `?` bottom-right on all three pages; hover reveals a card explaining the app (invisible bridge element so moving cursor → popup never flickers). Tap also toggles it (`.open` class, for touch screens); tap outside or Escape closes. The card ends with a quiet "found a bug / got a suggestion?" mailto link, and on the sorter lists the keyboard shortcuts (hidden on touch screens)
- Share previews — `description`, `og:*` and `twitter:card` meta tags on all three pages; `og:image` is the logo as an absolute https URL
- One import button — takes a rekordbox `.xml`, audio files, or any mix (`importItems`). Browsers can't pick files and folders in one dialog, so "choose a folder" (landing) / "folder" (header) is a second, quieter picker. Dropping files or folders anywhere on the page imports them too (full-page "drop to import" overlay; folders walked with the entries API). Imports **add to** the library, never replace it; the status message says how many were new and how many were already there
- Rekordbox XML import (parses TRACK nodes from COLLECTION; the newest imported XML is kept for export)
- Audio file import — reads ID3 tags locally via jsmediatags (CDN), no audio is uploaded; falls back to "Artist - Title" filename parsing when tags are missing; skips non-audio and dotfiles
- Library — every track is stored once, keyed by `matchKey` (lowercase, accents and punctuation stripped, "Original Mix" dropped, "feat. X" moved from title to artists, artists sorted). A repeat import merges into the existing track and fills in missing fields; a **wanted** track that turns up in an import becomes **owned** and keeps its crates
- Saved library — the whole library (tracks, crates, crate links, sorter position, settings) is saved to localStorage (`allocrate.library`, debounced 300ms, flushed on `pagehide`). The imported XML is saved separately once per import (`allocrate.originalXML`); if it's too big it's skipped and export falls back to a fresh document. Every storage call is in try/catch. Another tab changing the library fires a `storage` event; the page reloads it and redraws (`librarychanged`), so tabs don't overwrite each other's additions
- Landing "welcome back." card when the library has tracks: "117 of 300 sorted · 6 crates · saved 2 hours ago", progress bar, a main button ("sort 41 tracks in your inbox", or "see your crates" when the inbox is empty) and "import more". Under the sorter: "saved in this browser · clear" with an inline confirm; clearing wipes the library and reloads. Red warning if a save fails
- Inbox sorting — the sorter's queue is the inbox (tracks in no crate). Resuming keeps the old queue and position, drops deleted tracks, and adds new inbox tracks to the end. A fresh import rebuilds the queue from the inbox
- Track sorting — one tap puts the track in that bin's crate (created on first use) and moves to the next track. Wanted tracks show a small "wanted" badge on the card
- Keyboard shortcuts — bins get keys in order 1–9, 0, a–z (`SHORTCUT_KEYS`). Keys are not shown on the buttons (owner's choice); they're listed in the help popup. Space = skip, Backspace = undo (also on the finished screen), Enter = confirm in multi-crate mode. Ignored while typing in a field or holding Cmd/Ctrl/Alt. A key press flashes the button's pressed-down look. Enter in the new bin box adds the bin
- Multi-crate mode toggle — bins toggle on/off, next button confirms, the track goes into every picked crate
- Preset bin groups (mood, timing, genre) with toggle pills — multiple can be active at once, deduped union
- Custom bin creation with golden-angle colour generation; a custom bin is a crate with `group: 'custom'`, created straight away so it persists even when empty
- All 19 preset bins have unique vibrant gradients; custom bins use high-saturation 30° hue-sweep gradients
- Live crate view on the right: each crate card has a coloured name pill, a big count, and its 5 newest tracks with "+ N more in the library". The count of the crate that just grew gives a small hop
- Progress bar and track counter (tabular figures, so the numbers don't jiggle)
- Motion — the next track card slides up once (0.3s ease-out, no overshoot); confetti in your crate colours on "all sorted." The preview button becomes a spinning record while playing. All of it is off under `prefers-reduced-motion`, which also zeroes every CSS animation and transition
- Skip, undo, skipped tracks second pass. Undo also un-skips a skipped track (before, it would come round again in the second pass)
- "more info" toggle on the track card reveals bpm/key/year, hides fields that are empty, hides itself when a track has none, resets collapsed per track
- Deezer audio preview — play/pause button on track card, 30s clip via JSONP, stale-request guard. No preview found → the play button just stays greyed out (hover says "no preview for this track"); there's deliberately no text message, because one appearing after the lookup made the card jump
- Finished state — when all tracks are sorted, sorting UI fades out and "all sorted." appears with a track/crate count, an "undo last" button and a link to the library's crate view
- Export XML — amends the original when one was imported (only tracks with a `rekordboxId` can go in), or builds a fresh rekordbox document from every owned track with a file path, numbered 1, 2, 3… Absolute paths are written as `file://localhost/...` URLs. Idempotent on re-export. Wanted tracks are never exported.
- Export crates — a zip containing one `.m3u8` per crate plus `create-folders.sh`, which builds an `Allocrate/` folder of subfolders filled with **symlinks** (nothing copied or moved, ~0 bytes). Per track: absolute paths (from rekordbox) as they are, relative paths (from file imports) resolved against the script's folder (`hasAbsolutePath`). Zip is written by a built-in stored-mode writer, no dependency.

## IDEngine
- Image via `<input accept="image/*">` with **no** `capture` attribute — `capture` forces iOS straight into the camera; without it iOS offers Photo Library / Take Photo / Choose File. Plus paste-from-clipboard on desktop
- Tesseract.js v5 via CDN does OCR client-side; text lands in an editable textarea so OCR mistakes can be fixed before searching
- Parser finds track *boundaries* first, on the whole text flattened (so OCR line-wraps mid-track don't matter): timestamps if there are 2+, otherwise a run of **consecutive** track numbers (3+). Sequence is what tells "20 Burnski" (track number) from "Vic 20 & Sinclair" (name). Tolerates one missed number. Falls back to one-track-per-line for unnumbered lists.
- "Tracklist:" style headers are dropped; trailing `*` markers stripped
- `w/`, `x` and `vs.` split a chunk into separate tracks only when *both* sides have their own "Artist - Song" — so "A - B w/ C - D" is two tracks but "Overmono vs. Lil Baby - BBY" stays one
- Within each chunk: split on a spaced hyphen or en/em dash (unspaced ASCII hyphens never split, so "Jay-Z" survives); no separator → artist "Unknown" rather than dropped
- Trailing brackets are stripped from the *search query* only ("Le Tigre (Original Mix)" searches as "Le Tigre"); the card still shows the full title
- Each result card links to YouTube, SoundCloud, Bandcamp and Spotify searches
- Send to library — every card is checked against the library by `matchKey`. Known tracks get an "in library" badge; the rest get an "add" tick box (ticked by default when the artist was detected). A bar above the results says "add N tracks to your library as wanted"; after adding it confirms with a link to `library.html#wanted`. Saves immediately (people close the tab right after)

## Library tab
- Views as pills with counts: all, inbox, recently added (grouped by day: today / yesterday / date), owned, wanted, by crate (coloured crate headings, then "not in a crate yet"). The view is kept in the address (`library.html#wanted`), so it survives a refresh and other pages can link to it
- Search box filters the current view by artist or title (normalised, so accents and punctuation don't matter), 120ms debounce
- Each row: title, artist, a status badge (tap to switch owned ↔ wanted), the crates it's in as coloured dots, search links (Spotify, Apple Music, YouTube, Bandcamp, Discogs, Beatport, Google; trailing brackets dropped from the query), and × to remove with an inline "remove? yes · no"
- Add by hand: one white bar (same width as the search box) holding the text box, a small wanted/owned switch and a flat dark "add" button (same look as the sorter's "add"; IDEngine's "add to library" matches it). "Artist - Title" (spaced hyphen or en/em dash), as wanted or owned. A duplicate says "already in your library, as owned". A new track switches to "recently added" and flashes
- Lists draw 100 rows at a time with "show more (N left)"
- Empty library: a short message pointing to allocrate, IDEngine and the add box
- Redraws when another tab changes the library

## Key data structures
- `library` (library.js, saved as `allocrate.library`, `version: 2`):
  - `tracks` — `{ id, artist, title, matchKey, status, ownedVia, addedVia, addedAt, rekordboxId, location, bpm, key, year }`. `status` is `'owned'`/`'wanted'`; `ownedVia` is `'rekordbox'`/`'file'`/`'manual'` or null; `addedVia` also allows `'tracklist'`. Empty fields are left undefined so they don't take up storage
  - `crates` — `{ id, name, colour: { bg, text, shadow }, group }`, `group` is a preset key or `'custom'`
  - `crateTracks` — `{ crateId, trackId }` links. Use `crateIndex()` to get both lookup directions at once
  - `sorter` — `{ queue, index, skipped }` (track ids), `settings` — `{ activePresets, multiMode, customBinCount }`
- Inbox — tracks with no `crateTracks` link (`inboxTracks()`)
- `presets` (app.js) — `{ mood, timing, genre }` each an array of `{ name, bg, text, shadow }` bin definitions. A crate is created the first time something is sorted into a preset bin
- `originalXML` (app.js) — the newest imported rekordbox XML, or null, which switches export to the fresh-document path
- `track.location` — absolute path decoded from the XML's `Location` attribute, or (file import) the path relative to the folder that was picked
- `queue` / `currentIndex` / `skipped` (app.js) — the sorter's track ids; on the second pass `queue` is the old `skipped`
- `isFinished` — boolean, true when all tracks in the current queue have been processed

## Design choices awaiting review
The design work from the stage 1–4 build (branch `claude-experiment`) hasn't been reviewed by the owner yet. The full numbered list (38 items) is in the stage 3+4 summary; the bulk of it is the "Design pass" commit (`c5b943f`). Already decided: the owner **rejected** the card flying into its crate and the record-spine bars in the crate cards as "too much" (removed, along with the crate bounce that was timed to the fly). Also rejected: the springy card entrance plus the "no preview available" line popping in, which made two motions per track. Rule: one motion per track change, and nothing should change the card's size after it appears. Keep motion restrained. Until the owner has been through it, don't build further on those choices or treat them as settled, and ask before changing them.

## Next steps
Full plan: "Allocrate Plan" doc. Direction: grow Allocrate into one library for every track a DJ cares about, owned or wanted, with sorting and IDEngine as tools on top. Quick and easy is the selling point. Stay vanilla JS; Supabase arrives in phase 4.

### Quick wins (do first)
- [x] Keyboard shortcuts on the sort screen: 1-9 assign bins, then 0 and letters for extra bins, space = skip, backspace = undo. (Keys listed in the help popup, not on the buttons.)
- [x] Share preview tags: `og:title`, `og:description`, `og:image` (logo) in the `<head>` of index.html, idengine.html and library.html.
- [x] Feedback link: small "found a bug / got a suggestion" link (mailto, placeholder address in `shared.js`).
- [x] Help popup works on touch devices (tap to open, tap elsewhere to close).
- [ ] README: what it is, a screenshot, link to https://allocrate.app/.

### Phase 1: library structure and one import button
- [x] Restructure data into `tracks`, `crates`, `crateTracks` (see data model below). Each track gets `status` (owned / wanted), `ownedVia` (rekordbox / file / manual), `matchKey`, `addedAt`.
- [x] Merge the import buttons into one that detects input: `.xml` → rekordbox, audio files → tags (plus folders, and drag and drop). Owned for files/XML.
- [ ] Same button: image → OCR tracklist, text → tracklist, as wanted tracks.
- [x] Dedupe on `matchKey` (lowercase, strip punctuation, drop "Original Mix", move "feat." out of title). A repeat merges into the existing track.
- [ ] Record each repeat as a sighting (needs the `sightings` table).
- [x] Inbox = tracks in no crate. The sorter works through the inbox.
- [x] Save library to localStorage so it survives tab close. (Session save done in stage 2; the shape will change with the phase 1 data model, bump `SESSION_VERSION`.)

### Phase 2: library tab
- [x] New tab beside allocrate and IDEngine. Views: all, by crate, recently added, owned / wanted, inbox. Search box on top.
- [ ] "By source" view (the data is there: `addedVia`).
- [x] Search links on every track (Spotify, Apple Music, YouTube, Bandcamp, Discogs, Beatport, Google), built from artist + title.
- [x] Add a track by hand ("Artist - Title").
- [ ] Add a track from a link.
- [x] Crates can hold wanted tracks (they sit in the inbox, so the sorter offers them).

### Phase 3: sorting arena
- [ ] Mobile: track card on top, crate tiles below, drag the card into a crate. Tap a crate to open it.
- [ ] Sort from any view: inbox, one crate, only wanted tracks.
- [ ] Keep tap-to-sort as desktop default.

### Phase 4: accounts
- [ ] Supabase login and database via script tag (no build tools). Guest mode keeps working; guest data imports on sign-up.
- [ ] Privacy policy and delete-my-data option.

### Phase 5: matching purchases
- [x] Wanted track appears in a new import: same `matchKey` → merge automatically (done in stage 3's `mergeInto`).
- [ ] Close match (not identical `matchKey`) → ask the user to confirm. Merged track keeps its crates and sightings.

### Phase 6: IDEngine into the library
- [x] IDEngine results can be sent to the library as wanted tracks, with a tick-box preview before adding.
- [ ] Parsed tracklists save as `tracklists` + entries.
- [ ] iTunes Search API via JSONP for match, artwork, 30s preview, Apple link (no key).

### Planned data model (for phase 4, mirror it in localStorage before then)
- `tracks`: id, user_id, artist, title, version, label, match_key, status, owned_via, file_name, rekordbox_id, location, bpm, key, year, itunes_id, preview_url, artwork_url, added_at
- `sightings`: track_id, source_type, tracklist_id, seen_at
- `tracklists`: id, user_id, title, dj, date, url, raw_text
- `tracklist_entries`: tracklist_id, position, timestamp, track_id (null for "?"), raw_line
- `crates`: id, user_id, name, colour, group
- `crate_tracks`: crate_id, track_id

### Parked
- Serato support
- Better export for file-imported tracks (absolute paths), see known limitations
- Service connections (YouTube, Discogs possible; Spotify and Bandcamp effectively closed)
- CDJ USB export: leave to rekordbox via XML
- Plain-English parsing instructions via an AI model

## Known limitations
- File-import XML exports have no absolute `Location` — browsers never expose absolute paths, so rekordbox may not relink those tracks. Workarounds: use "export crates" (the script builds real folders), or rekordbox's own Relocate. XML imports are unaffected, since their absolute paths come from the source file.
- `create-folders.sh` is POSIX sh, so macOS/Linux only. No Windows .bat equivalent yet.
- Browser storage is about 5 MB per site. A big rekordbox XML won't fit, so export then builds a fresh document instead of amending the original. A very large library (tens of thousands of tracks) may not fit at all; the save line turns red when that happens. IndexedDB would lift the limit if it becomes a problem.
- Mixing sources: when an XML has been imported, export XML amends it, so tracks that only came from file imports (no `rekordboxId`) are left out of that XML. Export crates includes them.
- Two tracks with the same artist and title (e.g. an mp3 and a wav of one tune) become one library track; only the first file's path is kept.
- The feedback link points at a placeholder address (`FEEDBACK_EMAIL` in `shared.js`) until a real one is set.
