# ADR-0005: Creator Channel Studio Redesign & Edit Video Modal

- **Status:** Accepted
- **Date:** December 2026

## Context
The original `Profile.jsx` page looked like an internal debugging dashboard: a flat centered avatar, oversized stat boxes including a dev-only **"Storyboards Ready"** counter, raw `alert()`/`confirm()` dialogs, and inline `storyboard: ready` / `Refresh Status` / `Open VTT` buttons on every video row. Creators also lacked an in-app UI to edit video title, description, thumbnail, and visibility.

## Alternatives Considered
- **Separate `/video/:id/edit` page:** Adds route overhead and breaks context when managing multiple uploads sequentially.
- **Two sequential requests (`PATCH /update` + `PATCH /toggle-publish`) on save:** Risks partial updates if one call succeeds and the other fails.
- **Deleting storyboard status/retry controls completely:** Removes useful recovery tooling for failed FFmpeg jobs.

## Decision
1. **Single-Request Atomic Metadata Update (`src/controllers/video.controller.js`):**
   - Enhanced `UpdateVideo` (`PATCH /videos/:VideoID/update`) to require only trimmed non-empty `title`, allow empty `description`, and strictly parse optional `isPublished` (`true`/`"true"` or `false`/`"false"`) so `FormData` saves Title, Description, Thumbnail, and Visibility atomically.
2. **Edit Video Modal with Live Chapter Preview (`WatchNest/src/components/EditVideoModal.jsx`):**
   - Validates thumbnail uploads (`image/*`, max `5MB`), uses `window.URL.createObjectURL`/`revokeObjectURL` for instant previews, blocks `Escape`/backdrop dismissal while saving, and reuses `parseChaptersFromDescription` to display detected chapters live as creators edit descriptions.
3. **Creator Studio Layout (`WatchNest/src/pages/Profile.jsx`):**
   - Widescreen cover banner (or dark `#080A0C`/`#00F0FF`/`#39FF14` mesh fallback), left-aligned overlapping avatar, inline bio with `Add channel bio →` link, right-aligned `+ Upload` / `Customize Channel` buttons, and compact KPI pills (`Total Views`, `Subscribers`, `Videos`).
   - Horizontal `motion/react` `layoutId` tab bar (`My Videos`, `Liked Videos`, `Playlists`) plus filter/sort strip (`All`/`Public`/`Private`, `Newest`/`Most Viewed`, title search).
   - Clean studio rows keeping `overflow-hidden` strictly on thumbnail containers so the `⋯` overflow menu (holding **Copy Watch Link**, **Storyboard Status / Refresh / Open VTT / Retry**, and **Delete**) is never clipped.
   - Replaced raw `confirm()`/`alert()` with a dark-glass delete confirmation modal and `ToastContext` notifications.

## Consequences & Trade-Offs
- **Creator-Ready UX Without Losing Recovery Tools:** Storyboard diagnostics remain accessible inside the `⋯` menu without cluttering daily video management.
- **Zero Player Impact:** `StoryboardVideoPlayer` remains completely untouched.
