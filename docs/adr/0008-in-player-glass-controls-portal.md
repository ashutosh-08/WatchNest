# ADR-0008: In-Player Frosted-Glass Pill Controls Portal

- **Status:** Accepted
- **Date:** December 2026

## Context
Player-mode toggles (**Ambient Glow**, **Miniplayer**, and **Theater Mode**) were rendered externally in the watch-page action bar below the video, cluttering metadata controls. WatchNest also wanted a modern, YouTube-style frosted-glass two-row Plyr control bar without modifying `StoryboardVideoPlayer`, its props, or its StrictMode-safe initialization.

## Alternatives Considered
- **Editing `StoryboardVideoPlayer` directly:** Violates the player isolation boundary and risks regressing fullscreen portals and hover-bounds logic.
- **Floating a separate React toolbar over the video:** Does not synchronize fade-out with `.plyr--hide-controls` or integrate cleanly with Plyr's native flex layout.

## Decision
1. **`.plyr__controls` DOM Portal (`WatchNest/src/components/PlayerControlsPortal.jsx`):**
   - Uses `window.MutationObserver` on `playerWrapperRef` to inject a single `<div class="wn-plyr-custom-slot">` immediately before `[data-plyr="fullscreen"]` (removing any existing slot first so React StrictMode never creates duplicates).
   - Keeps **only Theater Mode (`t`)** on the main right control bar pill (hidden during fullscreen and `< 1024px`).
   - Injects a single `<div class="wn-plyr-settings-slot">` inside Plyr's native settings home menu (`.plyr__menu__container [id$="-home"] [role="menu"]`) hosting **Ambient Glow** (`ON`/`OFF` badge) and **Miniplayer** (`i` keycap badge, hidden during fullscreen).
   - Cleans up both injected slots on unmount and prevents click bubbling into Plyr's play/pause handlers.
2. **Two-Row Frosted-Glass Pill Skin (`WatchNest/src/styles/index.css`):**
   - Keeps `.plyr__progress__container` full-width on row 1 (`order: 0`) with `overflow: visible` so `MostReplayedHeatmap`, `VideoChapters` notches, `TimelineOverlay` hotspot dots, VTT storyboard previews, and `.plyr__menu__container` popups never clip.
   - Anchors left controls flush left and right controls flush right (`margin-right: auto` on `.plyr__time--duration`) in translucent dark-glass pills (`rgba(12, 16, 22, 0.72)` + `backdrop-filter: blur(12px)`), with tightened mobile spacing (`< 640px`).
3. **Decluttered Action Bar (`WatchNest/src/pages/Watch.jsx`):**
   - Removed the 3 redundant external buttons beneath the video while keeping `t` and `i` keyboard shortcuts intact.

## Consequences & Trade-Offs
- **Cohesive In-Player UX & Zero Player Coupling:** All playback modes live inside the player control bar while `StoryboardVideoPlayer` stays untouched.
- **Trade-Off:** Relies on Plyr's standard `.plyr__controls` and `[data-plyr="fullscreen"]` DOM structure; future major Plyr upgrades should be visually spot-checked.

## YouTube-Grade Polish Pass (Update)
- **Fused Duration Pill (`0:26 / 35:22`):** Because `new Plyr(...)` mounts `current-time` without `duration`, `PlayerControlsPortal.jsx` observes `<video>` metadata and injects `.wn-plyr-duration-slot` after `.plyr__time--current`, fused seamlessly into one pill with `margin-right: auto`.
- **1-Second Center Play/Pause Bezel:** Hid Plyr's permanent `.plyr__control--overlaid` button and portaled a `pointer-events-none` `68px × 68px` frosted-glass Play/Pause bezel into `.plyr` that plays for `950ms` only after user interaction (`scale(0.85) -> scale(1.12)` + fade out).
- **Crisp `24×24` SVG Icons & Micro-Interactions:** Upgraded Play/Pause, Volume/Mute, Settings (rotating `30deg` on `aria-expanded="true"`), Theater, and Fullscreen icons in place (preserving Plyr's `.icon--pressed` toggling), added hover seek-bar track thickening (`4px -> 6px`) with glowing `#39FF14` thumb, dark-glass `.plyr__tooltip` styling, and subtle press feedback.
