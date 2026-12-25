# ADR-0003: Live Timeline Emoji Reactions (Danmaku Removed)

- **Status:** Accepted
- **Date:** December 2026

## Context
WatchNest needed real-time, Loom-style floating emoji reactions synchronized to video playback without adding WebSocket infrastructure, modifying `StoryboardVideoPlayer`, or obscuring video content. An initial iteration also included Bilibili-style timed text bullets (danmaku).

## Alternatives Considered
- **WebSockets / Socket.io for live broadcast:** Unnecessary operational complexity for asynchronous VOD playback where viewers watch independently at different timestamps.
- **Keeping Danmaku text bullets over the video:** Timed text scrolling across the frame competes with video visuals and adds moderation/overlap overhead; future timestamped comments in the comments section are a better fit for text discussion.
- **Always-expanded reaction bar:** Adds visual clutter directly beneath the player on every watch page load.

## Decision
1. **Reaction-Only `VideoTimelineEvent` Schema (`src/models/videoTimelineEvent.model.js`):**
   - Stores `{ video, user, timestampSec, emoji }` with a compound index `{ video: 1, timestampSec: 1 }`.
   - `GET /videos/:VideoID/timeline-events` filters `{ video: VideoID, emoji: { $ne: "" } }` (safely ignoring any legacy test danmaku rows), fetches the 500 most recent reactions, sorts ascending by `timestampSec`, and returns `{ reactions }`.
   - `POST /videos/:VideoID/timeline-events` (`verifyJWT`) accepts `{ timestampSec, emoji }`, enforces the emoji whitelist (`🔥`, `😂`, `😮`, `👏`, `❤️`, `🤯`), clamps `timestampSec >= 0`, and rejects with `429` if the user's previous reaction is `< 3s` old or if the user already has `>= 20` reactions on the video.
   - `deleteVideo` cascades cleanup via `VideoTimelineEvent.deleteMany({ video: VideoID })`.
2. **Non-Invasive Reaction Overlay (`TimelineOverlay.jsx`, `styles/index.css`):**
   - Strictly `pointer-events-none`, mounted inside `playerWrapperRef` at `z-[2]`, returning `null` immediately when `overlayEnabled` is `false`.
   - Confines floating `AnimatedEmoji` bursts to the far-right `2%..14%` edge with a rolling **max 3/sec** spawn cap and **max 10** concurrent bursts, pausing animations when `<video>` pauses and respecting `prefers-reduced-motion`.
   - Ignores `timeupdate` windows where `delta < 0` or `delta > 1.5` (resyncing `lastTimeRef` only) and tracks `firedIdsRef` (cleared on `seeking` / `videoId` change) including optimistic local IDs and persisted server `_id`s so reactions never double-fire.
   - Portals subtle reaction hotspot dots onto `.plyr__progress` (`z-[1]`).
3. **Single-Button Collapsible UI & Master Switch (`TimelineInteractionBar.jsx`, `Watch.jsx`):**
   - Collapses the 6 animated emoji stamp buttons (`600ms` client cooldown) behind a single **`Live Reactions`** trigger button (collapsed by default, with reaction count badge).
   - Pairs it with a master **`ON` / `OFF`** overlay switch persisted in `localStorage` (`wn_timeline_overlay_enabled`).

## Consequences & Trade-Offs
- **Cleaner Video Stage & Lower Complexity:** Removing Danmaku eliminates lane scheduling, container-query glide CSS, and duplicate-text checks while keeping text discussion reserved for future timestamped comments.
- **Zero Player Coupling & Smooth 60 FPS Motion:** Runs purely on GPU-composited `transform`/`opacity` while leaving `StoryboardVideoPlayer` untouched.
- **Trade-Off:** The `500`-reaction cap keeps payload size bounded; older reactions rotate out on high-traffic videos until windowed fetching is needed.
