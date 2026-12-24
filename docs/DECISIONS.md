# WatchNest Architectural Decision Log (ADRs)

Concise record of key architectural decisions and trade-offs across the WatchNest backend and frontend.

---

## ADR-001: FFmpeg Background Storyboard Pipeline & Plyr Fullscreen Portal
- **Status:** Accepted
- **Context:** Video uploads need timeline hover previews (sprite sheets + WebVTT `#xywh` cues) without blocking the upload HTTP response or breaking Plyr's fullscreen DOM container.
- **Decision:**
  - Run FFmpeg storyboard generation asynchronously after `UploadVideo` responds using an in-memory `activeJobs` `Set` and `setImmediate` (`src/services/storyboard.service.js`), gated by `ENABLE_STORYBOARD === "true"`.
  - Generate `10x10` sprite sheets (`160x90` tiles every `5s`) and `storyboard.vtt` in a temporary directory (`os.tmpdir()`), upload both to Cloudinary, update `Video.storyboardStatus` (`none` -> `processing` -> `ready` | `failed`), and clean up the temp directory in `finally`.
  - On the frontend (`WatchNest/src/pages/Watch.jsx`), render `#xywh` sprite previews inside `StoryboardVideoPlayer` via `createPortal` into the active `overlayHost` tracked across Plyr's `ready`, `enterfullscreen`, `exitfullscreen`, and `fullscreenchange` events.
- **Consequences:**
  - Upload responses return immediately; failed storyboard jobs can be retried by the owner via `POST /videos/:VideoID/storyboard/retry`.
  - In-memory job tracking assumes a single Node process (no external queue persistence across restarts).
  - Hover previews continue working seamlessly inside browser and Plyr fullscreen modes.

---

## ADR-002: Phase 1 Likes Architecture (Partial Unique Indexes, `optionalVerifyJWT`, & Optimistic UI Toggle)
- **Status:** Accepted
- **Context:** Likes must support both videos and comments on a shared `Like` collection, expose `likesCount` and `isLiked` on public read endpoints without breaking unauthenticated viewers, and feel instant while preventing duplicate likes on rapid clicks.
- **Decision:**
  - **Database (`src/models/like.model.js`):** Define two compound unique indexes—`{ video: 1, likedBy: 1 }` and `{ comment: 1, likedBy: 1 }`—with `partialFilterExpression` (`$type: "objectId"`) so unset `video` or `comment` fields do not collide.
  - **Auth (`src/middlewares/auth.middleware.js`):** Add `optionalVerifyJWT` on `GET /videos/:VideoID` and `GET /comments/:videoId` to populate `req.user` when a valid token is present and fall back to `req.user = null` otherwise.
  - **API & Filtering (`src/controllers/like.controller.js`):** Handle `E11000` race conditions idempotently in `toggleVideoLike` / `toggleCommentLike`, and sort `getLikedVideos` by `createdAt: -1` while filtering out deleted or `isPublished: false` videos.
  - **Frontend (`WatchNest/src/pages/Watch.jsx`):** Apply optimistic `isLiked` / `likesCount` updates with error rollback, disable like buttons while a toggle request is in flight, and redirect unauthenticated clicks to `/login`.
- **Consequences:**
  - Duplicate like documents are prevented at the database level even under concurrent requests.
  - Public video/comment pages load `likesCount` for guests and `isLiked` for signed-in users in the initial fetch.
  - UI updates feel instantaneous while remaining consistent with server state on failure.

---

## ADR-003: Phase 2 Playlists Architecture (Route Ordering, Ownership Enforcement, & `$addToSet` Deduplication)
- **Status:** Accepted
- **Context:** Playlists need full CRUD plus video add/remove operations aligned with `playlistService`, strict creator ownership enforcement, and duplicate-free video lists without Express route collisions.
- **Decision:**
  - **Route Ordering (`src/routes/playlist.routes.js`):** Register `/user/:userId`, `/add/:videoId/:playlistId`, and `/remove/:videoId/:playlistId` before `/:playlistId` so static segments are never captured as `:playlistId`.
  - **Ownership & Validation (`src/controllers/playlist.controller.js`):** Centralize ObjectId validation and creator checks in `requireOwnedPlaylist(playlistId, req.user._id)`, trim `name` (rejecting empty names with `400`) and default `description` to `""`, and sort `getUserPlaylists` by `createdAt: -1`.
  - **Idempotent Membership:** Use `$addToSet` in `addVideoToPlaylist` and `$pull` in `removeVideoFromPlaylist`, and filter out deleted or `isPublished: false` videos in read aggregations.
- **Consequences:**
  - Adding the same video twice is idempotent and never creates duplicate entries in `Playlist.videos`.
  - Only the playlist creator can mutate or delete a playlist, while public playlist views remain accessible and exclude unpublished/deleted videos.

---

## ADR-004: Public Channel Profiles with `optionalVerifyJWT` & Owner-Filtered Video Feeds
- **Status:** Accepted
- **Context:** `/channel/:username` must be publicly viewable by logged-out guests while still returning accurate `isSubscribed` status for signed-in users, and must display only the creator's published videos and playlists.
- **Decision:**
  - **Optional Auth (`src/routes/user.routes.js` & `src/controllers/user.controller.js`):** Attach `optionalVerifyJWT` to `GET /users/c/:username`, normalize `username?.trim().toLowerCase()`, omit `email` from the public projection, return `404` if not found, and compute `isSubscribed` safely when `req.user` is `null`.
  - **Owner Filter (`src/controllers/video.controller.js`):** Extend `GET /videos` (`getAllVideos`) with an optional `userId` query parameter (validated as a Mongoose ObjectId) paired with `isPublished: true`.
  - **Frontend (`WatchNest/src/pages/Channel.jsx`):** Render channel banner, avatar, subscriber count, **Videos** and **Playlists** tabs, and an optimistic **Subscribe / Supporter** toggle (or **Manage Channel** link to `/profile` for the owner).
- **Consequences:**
  - Guest viewers can browse any creator channel without auth errors, while authenticated viewers see live subscription state.
  - Unpublished videos remain hidden from public channel pages.

---

## ADR-005: Unpublished Video Privacy & Upload-First / Best-Effort Cloudinary Cleanup
- **Status:** Accepted
- **Context:** Videos with `isPublished: false` were previously accessible via direct ID lookups and interaction endpoints, and replacing or deleting media left orphaned assets in Cloudinary and stale references in MongoDB.
- **Decision:**
  - **Privacy Enforcement:** Gate `GET /videos/:VideoID`, `GET /videos/:VideoID/storyboard`, `POST /videos/:VideoID/views`, comment read/add, video like toggle, and playlist video add so `isPublished: false` videos return `404` ("Video not found or is private") to non-owners while remaining accessible to the owner.
  - **NoSQL Cascade (`deleteVideo`):** Query `Comment.find({ video: VideoID }).distinct("_id")` before deleting comments so `Like.deleteMany` removes both video likes and comment likes, and `$pull` the video ID from `Playlist.videos` and `User.watchHistory`.
  - **Cloudinary Cleanup (`src/utils/cloudinary.js`):** Add `deleteFromCloudinary(assetUrl, resourceType)` using `extractCloudinaryPublicId` (preserving nested folders after `/upload/(?:v\d+/)?` and keeping extensions only for `raw` `.vtt` files). Always upload and persist to MongoDB first, then delete the previous asset only when `previousUrl && previousUrl !== newUrl` inside a non-throwing `try/catch`.
- **Consequences:**
  - Private/unpublished videos cannot be viewed, counted, commented on, liked, or added to playlists by other users.
  - Deleting or updating media avoids orphaned Cloudinary files without risking failed API responses if an external asset was already missing.

---

## ADR-006: Independent Settings Cards & Live `AuthContext` State Sync
- **Status:** Accepted
- **Context:** Users navigating to `/settings` from `Navbar.jsx` need to update profile details, avatar/cover branding, password, and watch history without losing unsaved work in other sections or needing a full page reload for the navbar to reflect updates.
- **Decision:**
  - **Independent Sections (`WatchNest/src/pages/Settings.jsx`):** Separate `/settings` into 4 self-contained cards (Profile Details, Channel Branding, Security, Watch History), each with its own submit handler, in-flight lock, and inline feedback.
  - **Live Context Sync (`WatchNest/src/context/AuthContext.jsx`):** Expose `syncUser(nextUser)` so `Settings.jsx` can call `userService.*` directly while immediately syncing the updated user object into `AuthContext` (updating `Navbar.jsx` avatar and name live).
  - **Backend Hardening (`src/controllers/user.controller.js` & `src/routes/user.routes.js`):** Enforce trimmed non-empty `fullName`, valid/unique `email` (`409` on conflict), minimum password length (`6+` chars), and add `DELETE /users/history` (`clearWatchHistory`).
- **Consequences:**
  - Each settings action is isolated, predictable, and immediately reflected across the app shell.
  - `Navbar.jsx`'s `/settings` link now resolves to a protected settings page and all known codebase drift items in `api-and-schema.md` are resolved.

---

## ADR-007: Muted Video Hover Previews (`HoverVideoPreview`)
- **Status:** Accepted (December 2026)
- **Context:** Video cards across `Home`, `Search`, `Channel`, `Profile`, and `Watch` (`Up Next`) needed smooth, YouTube-style hover previews without bloating initial page load, interfering with active playback, or breaking card click navigation.
- **Alternatives Considered & Why Rejected:**
  - *VTT Sprite-Sheet Hover Cycling:* Reusing FFmpeg storyboards produced low-FPS jumping frames, visual tearing across sprite boundaries, and did not match real video motion. FFmpeg VTT storyboards remain strictly dedicated to in-player timeline scrubbing inside `StoryboardVideoPlayer`.
  - *Full-Resolution Video Preload on Cards:* Caused excessive bandwidth usage and contention with active playback on `/watch/:id`.
- **Decision:**
  - Built a reusable `WatchNest/src/components/HoverVideoPreview.jsx` component wired into both `VideoCard.jsx` and `Watch.jsx` (`Up Next`), backed by `videoFile: 1` projections in `src/controllers/video.controller.js` (`getAllVideos`, `getUserVideos`) and `src/controllers/like.controller.js` (`getLikedVideos`).
  - Added `getHoverPreviewVideoUrl()` in `WatchNest/src/utils/media.js` to inject Cloudinary delivery transforms (`w_480,c_limit,q_auto:eco,f_auto,ac_none/`) for lightweight, audio-stripped previews, with automatic fallback to the raw `videoFile` URL on `onError`.
  - Enforced performance and UX guardrails: desktop mouse-only activation (`pointerType === 'mouse'`), `prefers-reduced-motion` respect, `250ms` hover-intent delay before mounting `<video preload="none" />`, explicit `videoEl.muted = true` autoplay handling, opacity-only crossfade on `onPlaying`, `pointer-events-none` on preview layers to preserve instant navigation, a GPU-composited `#39FF14` `scaleX` bottom progress bar, and immediate pause/unmount cleanup on pointer leave or click.
  - Removed the obsolete `WatchNest/src/utils/storyboard.js` card-hover utility while leaving `StoryboardVideoPlayer` untouched.
- **Consequences & Trade-offs:**
  - Smooth, native-FPS hover previews with minimal bandwidth overhead and zero interference with `StoryboardVideoPlayer` or `/watch/:id` navigation.
  - Slight initial transform latency may occur on the first-ever Cloudinary hover for an uncached video before CDN edge caching kicks in.
