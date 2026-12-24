---
name: watchnest-platform
description: >-
  Full-stack architecture, API/schema contracts, FFmpeg storyboard pipeline, and
  convention verification for the WatchNest MERN video streaming repository
  (Express 4, Mongoose 8, JWT, Multer, Cloudinary, FFmpeg, React 18, Vite 5,
  Tailwind, Plyr). Activate when adding, upgrading, or debugging Mongoose models,
  Express routes/controllers, auth or upload middleware, FFmpeg storyboards, or
  WatchNest React pages, API services, and Plyr player components. Don't use for
  generic React/Node questions unrelated to this repo.
---

# WatchNest Platform Skill

Use this skill to implement features and fixes consistently across the WatchNest backend (`src/`) and frontend (`WatchNest/src/`).

## Routing Decision Tree
- **Touching models, routes, env vars, or known drift?** Read [references/api-and-schema.md](references/api-and-schema.md) first.
- **Touching video uploads or storyboards?** Follow Steps 3 and 4 (Multer cleanup + Cloudinary + `storyboard.service.js`).
- **Touching React UI, routes, or Plyr player?** Follow Step 5 (`api.service.js`, `App.jsx`, `Watch.jsx`) and [references/design-system.md](references/design-system.md).
- **Ready to finish?** Run Step 6 non-blocking checks; never run blocking dev servers (`npm run dev`, `npm start`) as verification.

## Steps

### 1. Scope & Load Reference Truth
Identify affected layers in `src/` (backend) and `WatchNest/src/` (frontend). Read [references/api-and-schema.md](references/api-and-schema.md) before modifying Mongoose models, Express routes, or frontend API services.

### 2. Update Mongoose Models Safely
1. Place schemas under `src/models/` using valid Mongoose types (`String`, `Number`, `Boolean`, `Schema.Types.ObjectId`) with `timestamps: true`.
2. Verify every `ref` matches the exact registered model name (`User`, `Video`, `Comment`, `Subscription`, `Like`, `Playlist`, `Tweet`).
3. Preserve `mongoose-aggregate-paginate-v2` plugins on `video.model.js` and `comment.model.js`.

### 3. Implement Express Controllers, Routes & Uploads
1. Wrap every handler in `asyncHandler` (`../utils/asyncHandler.js`), throw `ApiError` (`../utils/ApiError.js`), return `ApiResponse` (`../utils/ApiResponse.js`), and normalize Cloudinary URLs with `toHttps` / `mediaUrl`.
2. Wire routes in `src/routes/` with `verifyJWT` (`../middlewares/auth.middleware.js`) and `upload` (`../middlewares/multer.middleware.js`), then mount routers in `src/app.js`.
3. For Multer uploads (`./Public/temp`, 100MB limit), always use safe optional chaining (`req.files?.thumbnail?.[0]?.path`) and unlink uploaded temp files if validation fails before `uploadOnCloudinary` runs.

### 4. Preserve the FFmpeg Storyboard Pipeline (`src/services/storyboard.service.js`)
- Gated by `ENABLE_STORYBOARD === "true"`.
- Keep `enqueueStoryboardGeneration({ videoId, sourceVideoUrl, intervalSec, durationSec })` non-blocking via the in-memory `activeJobs` `Set` and `setImmediate`.
- Generate `10x10` sprite sheets (`160x90` tiles every `5s`) + `storyboard.vtt` in `os.tmpdir()/watchnest-storyboard-*`, upload both to Cloudinary, update `Video` (`storyboardStatus`: `none` -> `processing` -> `ready` | `failed`), and always remove the temp directory in `finally`.
- Keep `GET /videos/:VideoID/storyboard` returning `{ status, spriteUrl, vttUrl, intervalSec, thumbWidth, thumbHeight, cues }` and `POST /videos/:VideoID/storyboard/retry` restricted to the video owner.

### 5. Wire React, Vite & Plyr Frontend (`WatchNest/src/`)
1. Add backend API calls inside `WatchNest/src/services/api.service.js` using the configured Axios client in `WatchNest/src/utils/api.js`.
2. Manage auth state via `WatchNest/src/context/AuthContext.jsx` (`useAuth()`) and protect authenticated routes with `<ProtectedRoute>` in `WatchNest/src/App.jsx`.
3. Register every navigation link target in `WatchNest/src/App.jsx`.
4. In `WatchNest/src/pages/Watch.jsx`, preserve `StoryboardVideoPlayer`'s `overlayHost` tracking (`ready`, `enterfullscreen`, `exitfullscreen`, `fullscreenchange`) and `createPortal` rendering for `#xywh` sprite-cropped previews.

### 5b. Record Architectural Decisions (Mandatory ADR Rule)
Whenever a new feature, architectural pattern, or significant technical trade-off is implemented, ALWAYS create a new sequential ADR in `docs/adr/XXXX-<kebab-case-title>.md` (following the template in `docs/adr/README.md`) and add it to the `docs/adr/README.md` index table before completing the task.

### 6. Verify Conventions & Build (Non-Blocking)
Run from the repository root before finishing:
- `node .agents/skills/watchnest-platform/scripts/verify_watchnest_conventions.mjs --strict` (pass `--help` to inspect checks)
- `node --check src/index.js`
- `npm --prefix WatchNest run lint`
- `npm --prefix WatchNest run build`
- Only start live servers (`npm run dev` on `:8000` or `npm --prefix WatchNest run dev` on `:5173`) when explicitly asked to run the live app.

## Gotchas
- **Filename typo in models:** `src/models/subsciption.models.js` is spelled without the `r`; match the existing filename unless deliberately refactoring all imports.
- **16KB JSON body limit:** `src/app.js` caps JSON/URL-encoded bodies at `16KB`; file uploads must use `multipart/form-data` via Multer.
- **Docker compatibility:** `Dockerfile` uses `node:20-bookworm-slim` with `ffmpeg` installed via `apt-get`; never rely exclusively on Windows binary paths without falling back to `ffmpeg` on `PATH`.