# WatchNest Frontend Architecture & Engineering Reference

Production-grade overview of `WatchNest/src/` (React 18, Vite 5, Tailwind CSS, Motion, and Plyr).

---

## 1. Design System & Visual Tokens
- **Canvas & Surfaces:** `#080A0C` deep canvas, `#12161C` elevated cards/sidebar, `#1C2128` raised modals/menus/popovers, and `rgba(255, 255, 255, 0.03–0.07)` glass surfaces.
- **Accents:** `#39FF14` (neon green primary CTAs, resume progress fill, upload/save accents), `#00F0FF` (cyan secondary accents, active nav state, links, focus rings, Plyr scrubber), `#00FF94` (success), `#FF3E3E` / `rose-300` (errors), and `amber-300` (`Unpublished` / processing badges).
- **Strict Zero Purple/Violet Policy:** No purple or violet hues anywhere in components, gradients, or states.
- **Typography:** `Plus Jakarta Sans` (weights 500, 600, 700; `font-display` / `font-sora`) with `tracking-[-0.02em]` on titles/headings, paired with `Inter` for body copy and `tabular-nums` on all view, subscriber, and like counters.
- **Scrollbar & Plyr Theming (`WatchNest/src/styles/index.css`):** Custom slim dark scrollbar (`scrollbar-width: thin`, `rgba(255, 255, 255, 0.16)` thumb on `#080A0C` track) and global Plyr CSS custom properties (`--plyr-color-main: #00f0ff`, `--plyr-range-track-height: 4px`, dark tooltip variables).

---

## 2. Black-Box Player Isolation (`StoryboardVideoPlayer`)
- `StoryboardVideoPlayer` (inside `WatchNest/src/pages/Watch.jsx`) owns Plyr initialization, React 18 StrictMode-safe `requestAnimationFrame` mounting, fullscreen `createPortal` (`overlayHost` tracking across `ready`, `enterfullscreen`, `exitfullscreen`, `fullscreenchange`), and VTT `#xywh` sprite hover previews.
- **Isolation Contract:** Surrounding Watch page features **never** modify `StoryboardVideoPlayer`, its props, or its internal effects. Instead, `Watch.jsx` wraps the player in `playerWrapperRef` and uses `window.MutationObserver` to safely attach listeners to the rendered `<video>` element for:
  1. Live Ambient Glow canvas sampling.
  2. Non-invasive Resume Progress tracking and auto-resume.

---

## 3. Zero-Restart Theater Mode
- `Watch.jsx` uses a single `lg:grid-cols-12` CSS Grid (`items-start`) where the three direct children—**Player slot**, **Info/Description/Comments slot**, and **Up Next `<aside>`**—remain in the exact same React fiber order in both Default and Theater modes.
- Toggling `isTheaterMode` (persisted under `wn_theater_mode` or via the `T` keyboard shortcut) only updates CSS Grid placement (`lg:col-span-8` vs `lg:col-span-12` with `.wn-theater-player` capping height at `66vh` and `object-fit: contain`), so active video playback never unmounts or restarts.

---

## 4. Live Video-Reactive Ambient Glow
- Behind the `relative z-10` player frame, `Watch.jsx` renders an expanded ambient layer (`-inset-x-10 -top-8 -bottom-16 z-0` with `.wn-ambient-glow` radial masking and `overflow-x-clip` on the outer grid).
- A static `video.thumbnail` `<img>` provides instant initial color bleed, while a `<canvas width={32} height={18}>` samples playing frames every `125ms` (`~8 FPS`) at `ctx.globalAlpha = 0.22` (first frame `1.0`) and on `seeked`/`play` events—gated by `ambientEnabled` (`wn_ambient_mode`), `!document.hidden`, and `prefers-reduced-motion: reduce`.

---

## 5. Motion Choreography & Live Emojis
- Wrapped globally in `<MotionConfig reducedMotion="user">` in `WatchNest/src/App.jsx`.
- **Like Button:** Wrist-pivoted thumbs-up (`transformOrigin: '20% 80%'`, `rotate: [0, -24, 8, 0]`, `scale: [1, 0.82, 1.24, 1]`), incrementing `likeBurstKey` SVG burst layer (1 `#00F0FF` sonar ring + 8 alternating `#39FF14`/`#00F0FF` radial rays), surface highlight flash, and `AnimatePresence mode="popLayout" initial={false}` rolling `tabular-nums` odometer (`y: ±12`).
- **Subscribe Button:** High-contrast solid white (`#FFFFFF` / `#080A0C`) when unsubscribed -> dark glass (`bg-white/[0.08] border-[#39FF14]/35`) when subscribed, with a diagonal `#39FF14`/`#00F0FF` light sweep, top-hinged ringing bell SVG (`transformOrigin: '50% 10%'`), `pathLength` sound-wave arcs, and `whileTap={{ scale: 0.94 }}`.
- **Live Emojis (`WatchNest/src/components/AnimatedEmoji.jsx`):** Maps curated Unicode emojis to Google Fonts' Noto Animated Emoji WebP CDN (`https://fonts.gstatic.com/s/e/notoemoji/latest/<hex>/512.webp`) with `onError` fallback to native glyphs, rendered inside the origin-aware emoji picker (with floating micro-burst on select) and inline inside comment text (`AnimatedEmojiText`).

---

## 6. Muted `<video>` Hover Previews (`HoverVideoPreview.jsx`)
- Used across `VideoCard.jsx` (`Home`, `Search`, `Channel`, `Profile`, `Subscriptions`) and `Watch.jsx` (`Up Next`).
- **Cloudinary Delivery Transform (`WatchNest/src/utils/media.js`):** `getHoverPreviewVideoUrl(url)` injects `w_480,c_limit,q_auto:eco,f_auto,ac_none/` after `/video/upload/` for lightweight, audio-stripped previews, with automatic fallback to the raw `videoFile` URL on `onError`.
- **Guardrails:** Desktop mouse-only (`pointerType === 'mouse'`), `prefers-reduced-motion` respect, `250ms` hover-intent delay before mounting `<video muted playsInline loop preload="none" />`, explicit `videoEl.muted = true` before `.play().catch(() => {})`, opacity-only crossfade on `onPlaying`, `pointer-events-none` on all preview layers, a GPU-composited `#39FF14` `scaleX` progress bar, and immediate pause/unmount on leave or click.

---

## 7. Subscriptions Feed & Resume Progress Tracking
- **Subscriptions Feed (`GET /subscriptions/feed` + `WatchNest/src/pages/Subscriptions.jsx`):**
  - Protected endpoint returning subscribed `channels` and published `videos` (`isPublished: { $ne: false }`, sorted `createdAt: -1`, paginated, optionally filtered by `channelId`).
  - Frontend resets `page` to `1` on channel filter change and uses a `requestIdRef` counter to discard stale async responses on rapid filter clicks.
- **Resume Progress (`WatchNest/src/utils/watchProgress.js`):**
  - Stores `{ [videoId]: { currentTime, duration, updatedAt } }` in `localStorage` (`wn_watch_progress`) inside `try/catch`, capped at the **100** most recently updated videos.
  - **Watch.jsx Tracking:** Auto-resumes once per `videoId` on `loadedmetadata` (when `>= 5s` and `< duration - 10s`) with a `Resumed at M:SS` info toast; throttles saves every `4s` on `timeupdate` plus immediate saves on `pause`, `seeked`, `visibilitychange` (hidden), and unmount; clears progress on `ended` or `>= 95%`.
  - **Visual Coordination:** `HoverVideoPreview` displays a `3px` `#39FF14` bottom resume bar (`scaleX`) whenever `resumeRatio > 0`, fading it out smoothly while the hover `<video>` is actively playing.

---

## 8. Performance & Accessibility Guardrails
- Animations use GPU-composited properties (`transform`, `opacity`, SVG `pathLength`) only; `aspect-video` containers and `tabular-nums` counters prevent layout shift (CLS).
- `<MotionConfig reducedMotion="user">` and `@media (prefers-reduced-motion: reduce)` disable/simplify motion, canvas sampling, and hover video previews.
- Hover video previews are gated to `pointerType === 'mouse'` so mobile/touch devices never waste cellular bandwidth.

---

## 9. Key Engineering Trade-Offs (Interview Q&A)
- **Why muted `<video>` previews instead of VTT sprite-sheet cycling on cards?**
  VTT sprite sheets generated at 5s intervals look choppy at card scale and tear across tile boundaries; transformed `480px` audio-stripped `<video>` (`ac_none,q_auto:eco`) delivers smooth native-FPS playback on demand while keeping FFmpeg VTT storyboards dedicated to `StoryboardVideoPlayer` timeline scrubbing.
- **Why `localStorage` (`wn_watch_progress`) instead of DB writes every 4 seconds?**
  Writing `timeupdate` to MongoDB every 4s per viewer creates unnecessary write amplification and auth coupling for guest viewers. Capped `localStorage` gives instant zero-latency resume bars across all grids and `/watch/:id` with zero backend load.
- **Why `MutationObserver` + `playerWrapperRef` instead of editing `StoryboardVideoPlayer`?**
  `StoryboardVideoPlayer` manages fragile Plyr DOM wrapping, React 18 StrictMode `requestAnimationFrame` lifecycle, and fullscreen `createPortal` overlays. Observing `<video>` externally preserves a strict black-box boundary and eliminates regression risk.
