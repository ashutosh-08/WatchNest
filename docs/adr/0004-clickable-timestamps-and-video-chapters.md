# ADR-0004: Clickable Timestamps, Auto-Parsed Video Chapters, and `?t=` Deep Linking

- **Status:** Accepted
- **Date:** December 2026

## Context
Creators and viewers need to jump directly to specific moments in videos via chapters, timestamped comments/descriptions, and shareable `?t=` deep links without adding backend schema complexity or modifying `StoryboardVideoPlayer`.

## Alternatives Considered
- **Dedicated `chapters` field in `Video` MongoDB schema:** Requires upload/edit UI changes, migration of existing descriptions, and extra API validation, whereas creators already write `0:00 Intro` lines in descriptions.
- **Replacing `wn_watch_progress` auto-resume unconditionally:** Breaks normal resume-watching behavior when no `?t=` parameter is present.
- **Rendering chapter dividers inside `StoryboardVideoPlayer`:** Violates player isolation and risks disrupting StrictMode-safe Plyr setup.

## Decision
1. **Pure Timestamp & Chapter Parsing (`WatchNest/src/utils/timestamps.js`):**
   - `parseChaptersFromDescription` extracts strictly ascending timestamp-prefixed lines (`M:SS`, `MM:SS`, `H:MM:SS`) within `duration`, requiring at least 2 valid chapters.
   - `tokenizeTextWithTimestamps` uses clean boundary checks so URLs, ports (`localhost:3000`), and malformed tokens (`12:345`) are never matched, enabling safe React rendering in `TimestampText.jsx` while preserving `#hashtag` links and `AnimatedEmojiText`.
2. **Non-Invasive `VideoChapters.jsx` & `.plyr__progress` Notches:**
   - Observes `<video>` inside `playerWrapperRef` via `window.MutationObserver` and updates `activeIndex` only on chapter transitions.
   - Portals `pointer-events-none` divider notches onto `.plyr__progress` (`z-[1]`) for `chapters.slice(1)` (`0 < startSec < duration`).
3. **`?t=` Deep Link Precedence, Share Popover & `+ Timestamp` Chip (`Watch.jsx`):**
   - `?t=` (supporting numeric seconds and `1h2m30s` strings) executes on `loadedmetadata` (or immediately if `readyState >= 1`) and skips `localStorage` auto-resume (`wn_watch_progress`) for that load.
   - Share popover builds links via `new window.URL(window.location.href)` (setting or deleting `t` cleanly) with outside-click and `Escape` dismissal.
   - Comment composer reads `<video>.currentTime` on click for the `+ Timestamp` chip to avoid per-second re-renders in `Watch.jsx`.

## Consequences & Trade-Offs
- **Zero Backend Changes & Instant Adoption:** Existing videos with timestamped descriptions automatically gain interactive chapters and seek-bar dividers.
- **Trade-Off:** Chapter parsing relies on standard line-prefixed timestamps (`0:00 Title`); non-standard inline formats are treated as clickable timestamps rather than chapters.
