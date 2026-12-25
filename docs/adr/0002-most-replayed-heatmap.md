# ADR-0002: Most Replayed Heatmap

- **Status:** Accepted
- **Date:** December 2026

## Context
Viewers watching long or technical videos benefit from seeing which segments other viewers watch and replay most frequently, without degrading Plyr seek-bar scrubbing, VTT storyboard hover previews, or backend write throughput.

## Alternatives Considered
- **Per-second event logging:** Storing individual playback timestamps or per-second MongoDB documents grows unboundedly with video length and viewer count.
- **Direct `$inc` loop per interval on the backend:** Iterating over `[start..end]` for every interval in a batch performs redundant work and nested loops when multiple intervals overlap.
- **Modifying `StoryboardVideoPlayer` directly:** Violates the player isolation boundary and risks destabilizing StrictMode-safe Plyr initialization and fullscreen portals.

## Decision
1. **100-Bucket Fixed Schema (`src/models/videoHeatmap.model.js`):**
   - Each `Video` maps 1:1 to a `VideoHeatmap` document storing a fixed 100-element `buckets` array (`0..99` normalized timeline buckets) and `totalSessions`.
   - `deleteVideo` cascades cleanup with `VideoHeatmap.deleteOne({ video: VideoID })`.
2. **Difference-Array + Prefix-Sum Aggregation (`src/controllers/video.controller.js`):**
   - `POST /videos/:VideoID/heatmap` accepts `{ intervals: [{ start, end }] }` (clamped to `0..99`, capped at 20 intervals per request).
   - A length-101 difference array (`diff[start] += 1`, `diff[end + 1] -= 1`) followed by a single $O(100)$ prefix-sum pass computes exact per-bucket deltas in $O(\text{intervals} + 100)$ time.
   - Because MongoDB rejects mixing `$setOnInsert` and `$inc` on the same `buckets` path in one update, `recordVideoHeatmap` performs an idempotent `updateOne(..., { $setOnInsert: ... }, { upsert: true })` (ignoring `err.code === 11000` on concurrent first writes) followed by `findOneAndUpdate(..., { $inc: incPayload })`.
   - `GET /videos/:VideoID/heatmap` applies a 3-point `[0.25, 0.5, 0.25]` smoothing kernel, normalizes to `0..1`, and derives `peakBucket` directly from the smoothed curve so the UI badge aligns with the visual peak.
3. **Non-Invasive Collector & Portal Overlay (`WatchNest/src/pages/Watch.jsx`, `MostReplayedHeatmap.jsx`, `utils/heatmap.js`):**
   - `Watch.jsx` observes the rendered `<video>` via `playerWrapperRef` + `window.MutationObserver` without editing `StoryboardVideoPlayer`.
   - Continuous playback segments are recorded on `timeupdate` and committed cleanly on `seeking` (before any jump, ignoring initial auto-resume seeks), `pause`, `ended`, every 25s, and on `visibilitychange`/unmount (via `window.fetch(..., { keepalive: true, credentials: 'include' })`).
   - `MostReplayedHeatmap.jsx` portals a `pointer-events-none` Catmull-Rom cubic Bézier SVG directly above `.plyr__progress` at `z-[1]` (beneath Plyr tooltips and VTT storyboard previews), revealing on controls hover with a horizontally clamped **"Most replayed"** pill near `peakBucket`.

## Consequences & Trade-Offs
- **Constant Storage & Predictable Queries:** Every video's heatmap stays fixed at 100 numbers regardless of duration or traffic.
- **No Player Coupling:** Works across Normal Mode and Theater Mode while leaving `StoryboardVideoPlayer` untouched.
- **Trade-Off:** 100 buckets equate to 1% timeline resolution per bucket, which is ideal for visual scrub-bar curves but intentionally coarse for very long videos.
