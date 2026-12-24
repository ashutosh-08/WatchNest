# WatchNest — Agent Workspace Rules

WatchNest is a full-stack MERN video streaming platform:
- **Backend** (repo root): Node.js ESM (`"type": "module"`), Express 4, MongoDB/Mongoose, JWT, Multer, Cloudinary, and FFmpeg storyboard generation.
- **Frontend** (`WatchNest/`): React 18, Vite 5, React Router v6, Tailwind CSS, Axios, Plyr, and Framer Motion.

## Core Architectural Rules
1. **ESM Imports:** Backend uses `"type": "module"`. Always include `.js` extensions on relative backend imports.
2. **Controller & Response Pattern:** Wrap async Express handlers in `asyncHandler` (`src/utils/asyncHandler.js`). Return successes with `ApiResponse` (`src/utils/ApiResponse.js`) and throw `ApiError` (`src/utils/ApiError.js`) for HTTP errors.
3. **Authentication:** Protect private/mutating routes with `verifyJWT` (`src/middlewares/auth.middleware.js`). Never return `password` or `refreshToken` in API responses.
4. **Media Uploads & Cleanup:** Use Multer (`src/middlewares/multer.middleware.js` -> `./Public/temp`) followed by `uploadOnCloudinary` (`src/utils/cloudinary.js`). Always guard optional `req.files` accesses with `?.[0]?.path` and unlink temp files even on early validation failures.
5. **Frontend API Boundary:** Route all backend HTTP requests through `WatchNest/src/utils/api.js` and `WatchNest/src/services/api.service.js` so `withCredentials: true` and the `Authorization: Bearer` interceptor apply. Never import `axios` directly inside `pages/` or `components/`.
6. **Secrets Safety:** Never read, log, hardcode, or commit `.env` values. Reference environment variable names only.
7. **Reference Sync:** Whenever you add or change a Mongoose model, Express route, or environment variable, update `.agents/skills/watchnest-platform/references/api-and-schema.md` in the same task.
8. **Decision Log (Mandatory ADR Rule):** Whenever a new feature, architectural pattern, or significant technical trade-off is implemented, ALWAYS create a new sequential ADR in `docs/adr/XXXX-<kebab-case-title>.md` (following the template in `docs/adr/README.md`) and add it to the `docs/adr/README.md` index table before completing the task.

## Commands (Non-Blocking vs. Live)
- **Verification (non-blocking):** `node --check src/index.js`, `npm --prefix WatchNest run lint`, `npm --prefix WatchNest run build`.
- **Live servers (blocking — run only when explicitly requested):** `npm run dev` / `npm start` (backend `:8000`), `npm --prefix WatchNest run dev` (frontend `:5173`).

## Deeper Context & Verification
- Activate the **`watchnest-platform`** skill (`.agents/skills/watchnest-platform/SKILL.md`) when working on Mongoose schemas, REST endpoints, Multer/Cloudinary uploads, FFmpeg storyboards, or React/Plyr player flows.