# ADR-0007: Persistent Floating Miniplayer

- **Status:** Accepted
- **Date:** December 2026

## Context
Viewers wanted to keep watching a video while navigating across Home, Subscriptions, Search, Channel, and Profile without interrupting playback, modifying `StoryboardVideoPlayer`, or creating dual-audio conflicts.

## Alternatives Considered
- **Reparenting `StoryboardVideoPlayer` across routes:** Breaks StrictMode-safe Plyr initialization, fullscreen `createPortal` hooks, and ambient/heatmap observers tied to `Watch.jsx`.
- **Browser OS PiP only:** Does not keep an in-app branded miniplayer visible inside WatchNest across browsers that lack or restrict PiP.

## Decision
1. **App-Level `MiniplayerContext` (`WatchNest/src/context/MiniplayerContext.jsx`):**
   - Stores `{ videoId, title, channelName, thumbnail, videoUrl, currentTime, isPlaying, volume, muted, playbackRate }` and a `handoffRef` for seamless return to `/watch/:id`.
   - Tracks `prevPathnameRef` so auto-close triggers only when transitioning *into* a `/watch/*` route, preventing same-tick race conditions when opening the miniplayer from `/watch/:id` before `navigate('/')`.
   - Provides `peekHandoff` / `consumeHandoff` so React StrictMode double-mounts only clear the handoff after the target `<video>` actually applies the seek.
2. **Native `<video>` Floating Miniplayer (`WatchNest/src/components/Miniplayer.jsx`):**
   - Mounted once inside `AppShell` (`App.jsx`), returning `null` whenever `pathname.startsWith('/watch/')`.
   - Responsive positioning (`fixed bottom-4 right-3 left-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[380px]`).
   - Restores time, volume, mute, playbackRate, and play state; offers hover controls (Play/Pause, Mute, optional OS PiP, Expand, Close), interactive `#39FF14` seek bar, and exits active OS PiP cleanly on Expand, Close, or unmount.
   - Syncs playback progress to `wn_watch_progress` (throttled ~2s and on pause/seek/close).
3. **Watch Page Trigger & Precedence (`WatchNest/src/pages/Watch.jsx`):**
   - Added a `Miniplayer` pill button and `i` keyboard shortcut that pauses the main player, opens the miniplayer, and navigates to `/`.
   - Resume precedence on `/watch/:id`: `?t=` deep link → miniplayer handoff → `wn_watch_progress`.

## Consequences & Trade-Offs
- **Zero Dual-Audio & Zero Player Coupling:** `StoryboardVideoPlayer` remains completely untouched while navigation stays seamless.
- **Trade-Off:** Opening the miniplayer starts a fresh native `<video>` request (typically served quickly from browser/CDN cache).
