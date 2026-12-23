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
