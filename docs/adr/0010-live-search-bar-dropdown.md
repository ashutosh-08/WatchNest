# ADR-0010: Live Search Bar Dropdown (Recent Searches & Instant Suggestions)

- **Status:** Accepted
- **Date:** December 2026

## Context
WatchNest's top navigation bar previously used a basic `<form>` that only navigated to `/search?q=...` on submit, offering no instant video/channel typeahead, no keyboard row navigation, and no recent search history.

## Alternatives Considered
- **Reusing `GET /videos?query=...` directly for keystroke typeahead:** Runs full aggregation pipelines with pagination overhead and returns no matching creator channels (`User` records).
- **Client-only filtering over loaded Home feed videos:** Misses unpublished-from-feed or older catalog videos and cannot match channels reliably.
- **Dedicated `GET /videos/suggestions?q=...` endpoint:** Executes two lightweight `.lean()` queries in parallel (`Promise.all`), returning up to 6 published videos and 3 matching channels with minimal payload size.

## Decision
1. **Backend Suggestions Endpoint (`src/controllers/video.controller.js`, `src/routes/video.routes.js`):**
   - Registered `GET /videos/suggestions` above `/:VideoID` routes so `"suggestions"` is never parsed as an ObjectId.
   - Escapes regex metacharacters on trimmed `q`, returns empty arrays when `q` is blank, and runs parallel `.lean()` queries for published videos (`isPublished: { $ne: false }`, limit `6`) and channels (limit `3`) with HTTPS-normalized `thumbnail` and `avatar` URLs.
2. **Modular `SearchBar` Component (`WatchNest/src/components/SearchBar.jsx`, `Navbar.jsx`, `api.service.js`):**
   - Added `videoService.getSearchSuggestions(query, { signal })` with `window.AbortController` support and silent cancellation handling (`ERR_CANCELED` / `CanceledError` / `AbortError`).
   - Added `220ms` debounced fetching, inline loading spinner, `wn_recent_searches` persistence in `localStorage` (max `6`, case-insensitive dedupe, per-item `×` and `Clear`), and a matte dark-glass dropdown (`#10141A` / `rgba(16, 20, 26, 0.95)`, `#FF2E54` active indicator).
   - Implemented `/` global focus shortcut, `ArrowDown`/`ArrowUp` row navigation (resetting `activeIndex` to `-1` when query/results change), `Escape` and `mousedown` outside-click dismissal (avoiding `onBlur` race conditions), and `/search?q=...` URL synchronization without auto-opening.

## Consequences & Trade-Offs
- **Fast Discovery & Clean Navbar:** Users can jump directly to matching channels (`/channel/:username`) or videos (`/watch/:id`) without leaving the current page, while `StoryboardVideoPlayer` remains untouched.
- **Trade-Off:** Regex-based `$or` matching works well for WatchNest's current catalog size; if the catalog scales significantly, MongoDB text/Atlas Search indexes can replace the regex query behind the same endpoint contract.
