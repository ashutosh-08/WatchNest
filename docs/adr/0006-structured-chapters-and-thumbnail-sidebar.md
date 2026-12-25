# ADR-0006: Structured Video Chapters & Thumbnail Sidebar

- **Status:** Accepted
- **Date:** December 2026
- **Supersedes (in part):** [ADR-0004](0004-clickable-timestamps-and-video-chapters.md) (replaces description-parsed chapters with explicit structured chapters while retaining clickable `TimestampText` and `?t=` deep linking).

## Context
Auto-parsing chapters from `video.description` required creators to format descriptions manually and offered no ON/OFF toggle or visual frame previews. WatchNest needed explicit, toggleable structured chapters in Upload & Edit, paired with a YouTube-style right-hand Chapters Sidebar showing storyboard frame thumbnails on `/watch/:id`.

## Alternatives Considered
- **Continue description-only parsing:** Forces creators to clutter video descriptions with timestamp lines and cannot cleanly toggle chapters off without deleting description text.
- **Generating separate chapter thumbnail images on Cloudinary:** Redundant storage and FFmpeg work when WatchNest already generates VTT sprite sheets.

## Decision
1. **Structured Chapters Schema & Validation (`src/models/video.model.js`, `src/controllers/video.controller.js`):**
   - Added `chaptersEnabled` (Boolean, default `false`) and `chapters` (`[{ title, startSec }]`, max 50, sorted ascending, deduplicated by `startSec`, filtered against `duration` after Cloudinary upload).
   - Both `UploadVideo` and `UpdateVideo` accept `chaptersEnabled` (strictly parsed for `FormData` strings) and JSON/array `chapters`.
2. **Reusable `ChapterEditor.jsx` (`Upload.jsx`, `EditVideoModal.jsx`):**
   - Provides an `Enable Chapters` ON/OFF switch (default OFF on Upload; auto-seeds `0:00` + second starter row when toggled ON with empty list; preserves rows when toggled OFF) and chronological sorting on blur.
3. **YouTube-Style Chapters Sidebar with Storyboard Frame Thumbnails (`VideoChapters.jsx`, `Watch.jsx`):**
   - Renders only when `video.chaptersEnabled === true` and `chapters.length >= 2`.
   - Defaults the Chapters Sidebar Panel to open above *Up Next* (collapsible via its `X` button and the compact `Chapters • Title (M:SS)` trigger pill below the player), without calling `scrollIntoView()` on playback transitions.
   - Crops exact frame thumbnails from existing storyboard sprite sheets using cached `naturalWidth`/`naturalHeight` and percentage `backgroundSize`/`backgroundPosition` math, falling back to `getOptimizedThumbnail(video.thumbnail)` when storyboards aren't ready.
   - Keeps `pointer-events-none` chapter divider notches on `.plyr__progress` (`z-[1]`, skipping `0:00`) while leaving `StoryboardVideoPlayer` untouched.

## Consequences & Trade-Offs
- **Clean Descriptions & Zero Extra Media Cost:** Descriptions stay readable and chapters reuse existing FFmpeg storyboards.
- **Trade-Off:** Existing videos without `chaptersEnabled: true` do not display a chapter sidebar until a creator enables chapters in `EditVideoModal`.
