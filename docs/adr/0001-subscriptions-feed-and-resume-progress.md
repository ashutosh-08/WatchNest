# ADR-0001: Subscriptions Feed & Client-Side Resume Progress Tracking

- **Status:** Accepted
- **Date:** December 2026

## Context
Users needed a dedicated `/subscriptions` feed to track new uploads from creators they follow, plus persistent resume-watching progress bars on video cards and automatic playback resumption on `/watch/:id`—without modifying `StoryboardVideoPlayer` or overloading the backend database with frequent progress writes.

## Alternatives Considered
1. **Database-Backed Watch Progress Polling:** Writing playback timestamps to MongoDB every 4s via `PATCH` requests. Rejected due to high write amplification, network overhead, and inability to support guest viewers.
2. **Modifying `StoryboardVideoPlayer` Directly:** Passing `onTimeUpdate` / `initialTime` props into `StoryboardVideoPlayer`. Rejected to preserve strict black-box isolation around Plyr's StrictMode lifecycle and fullscreen `createPortal` overlays.
3. **Separate Overlapping Progress Bars:** Rendering independent resume and hover-preview progress bars in `VideoCard` and `Watch`. Rejected because stacked bars flicker and clash visually during hover playback.

## Decision
- **Backend (`GET /subscriptions/feed`):** Added an authenticated feed endpoint in `src/controllers/subscription.controller.js` and `src/routes/subscription.routes.js` (registered before dynamic `/:param` routes) returning subscribed `channels` and paginated published `videos` (`isPublished: { $ne: false }`, optional `channelId` filter, `videoFile: 1` and `ownerDetails` projections).
- **Subscriptions UI (`WatchNest/src/pages/Subscriptions.jsx`):** Added `/subscriptions` with a horizontal subscribed-channels filter strip, `page` reset on filter change, and `requestIdRef` stale-response cancellation.
- **Client-Side Progress (`WatchNest/src/utils/watchProgress.js`):** Persisted `{ [videoId]: { currentTime, duration, updatedAt } }` in `localStorage` (`wn_watch_progress`, capped at 100 entries) with `try/catch` guards.
- **External `<video>` Observation (`Watch.jsx`):** Used `playerWrapperRef` + `window.MutationObserver` to auto-resume once per `videoId` (`>= 5s` and `< duration - 10s`), throttle saves every `4s` on `timeupdate` (plus `pause`, `seeked`, `visibilitychange`, unmount), and clear at `>= 95%` or `ended`.
- **Coordinated Progress Bar (`HoverVideoPreview.jsx`):** Rendered a `3px` `#39FF14` `scaleX` resume bar (visible on mobile and `prefers-reduced-motion` too) that fades out while the hover preview `<video>` is actively playing.

## Consequences & Trade-Offs
- Zero backend write overhead for playback tracking, instant resume bars across all video grids, and zero regression risk to `StoryboardVideoPlayer`.
- Resume progress is per-browser (`localStorage`) rather than synced across devices; a future server-sync layer can be added behind `watchProgress.js` without changing UI components.
