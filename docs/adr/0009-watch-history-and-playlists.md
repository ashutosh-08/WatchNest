# ADR-0009: Watch History, Watch Later, and Playlist Queue Auto-Advance

- **Status:** Accepted
- **Date:** December 2026

## Context
WatchNest had a `watchHistory` array on `User` that was never populated on authenticated views, no dedicated `/history` or `/playlists` hub pages, no system **Watch Later** playlist, and no in-watch playlist queue or auto-advance on `/watch/:id`.

## Alternatives Considered
- **Separate `WatchHistory` collection:** Adds extra joins and breaks `deleteVideo` `$pull` compatibility with `User.watchHistory`; keeping `watchHistory` + `watchHistoryTimestamps` on `User` (capped at `200`) preserves backward compatibility while supporting `watchedAt` and exact recency order.
- **Mixing `$pull` and `$push` on `watchHistory` in one MongoDB update:** Fails with a path conflict error; using two sequential atomic `User.updateOne` calls (`$pull` then `$push`) cleanly bumps re-watched videos to index `0`.
- **Creating Watch Later during user registration only:** Leaves existing users without Watch Later; lazy atomic provisioning (`findOneAndUpdate(..., { $setOnInsert: ... }, { upsert: true })` backed by a partial unique index `{ creator: 1, type: 1 }`) covers both existing and new accounts safely under React StrictMode concurrency.

## Decision
1. **Deduplicated Watch History (`src/controllers/video.controller.js`, `user.controller.js`, `user.routes.js`):**
   - `incrementVideoViews` updates `watchHistory` and `watchHistoryTimestamps` (capped at `200`) when `req.user?._id` is present.
   - `GET /users/history` (and `/users/watch-history`) preserves exact recency order and attaches `watchedAt`; `DELETE /users/history/:videoId` removes single items; `DELETE /users/history` clears all.
2. **System Watch Later & Playlists (`src/models/playlist.model.js`, `playlist.controller.js`, `playlist.routes.js`):**
   - Added `isSystem`, `type` (`"custom" | "watch-later"`), and a partial unique index on `{ creator: 1, type: 1 }` for `watch-later`.
   - Registered `GET /playlists/my` and `POST /playlists/watch-later/toggle/:videoId` before `/:playlistId`.
   - Protected system playlists from modification/deletion (`403`) and unauthorized viewing (`403`).
3. **Frontend Pages, Save Modal & In-Watch Queue (`History.jsx`, `Playlists.jsx`, `PlaylistDetail.jsx`, `SaveToPlaylistModal.jsx`, `PlaylistQueuePanel.jsx`, `Watch.jsx`):**
   - Added `/history` and `/playlists` to `Sidebar.jsx` and `App.jsx`, upgraded `PlaylistDetail.jsx` with Play All & Shuffle, and extracted `SaveToPlaylistModal.jsx` with Watch Later pinned first.
   - Mounted `PlaylistQueuePanel` when `?list=:playlistId` is present and observed `<video>` `ended` via `playerWrapperRef` (with a per-`videoId` `autoAdvancedForIdRef` guard and non-repeating shuffle selection) without modifying `StoryboardVideoPlayer`.

## Consequences & Trade-Offs
- **Seamless Continuity & Zero Player Coupling:** Watch History, Watch Later, and Playlist Queue auto-advance integrate cleanly with `wn_watch_progress` resume bars while leaving `StoryboardVideoPlayer` untouched.
- **Trade-Off:** Loop/Shuffle states are encoded in URL search params so queue playback survives video transitions cleanly.
