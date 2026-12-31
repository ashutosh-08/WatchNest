# WatchNest API, Schema & Drift Reference

> Static source of truth for Mongoose models, Express routes, frontend architecture, environment variables, and known drift. Read on demand from `SKILL.md`.

---

## 1. Mongoose Models (`src/models/`)
Database name: `videotube` (`src/constants.js`).

| Model | File | Key Fields & Types | Refs |
| :--- | :--- | :--- | :--- |
| `User` | `src/models/user.model.js` | `username` (String, unique, lower), `email` (String, unique, lower), `fullName` (String), `avatar` (String), `coverImage` (String), `watchHistory` (ObjectId[]), `watchHistoryTimestamps` (`[{ video, watchedAt }]`), `password` (String, bcrypt pre-save), `refreshToken` (String) | `watchHistory[]` -> `Video` |
| `Video` | `src/models/video.model.js` | `videoFile` (String), `thumbnail` (String), `title` (String), `description` (String), `duration` (Number), `views` (Number, default 0), `isPublished` (Boolean, default true), `owner` (ObjectId), `chaptersEnabled` (Boolean, default false), `chapters` (`[{ title, startSec }]`), `storyboardStatus` (`none\|processing\|ready\|failed`), `storyboardSpriteUrl` (String), `storyboardVttUrl` (String), `storyboardIntervalSec` (Number, 5), `storyboardThumbWidth` (Number, 160), `storyboardThumbHeight` (Number, 90) | `owner` -> `User` |
| `Comment` | `src/models/comment.model.js` | `content` (String), `video` (ObjectId), `owner` (ObjectId) | `video` -> `Video`, `owner` -> `User` |
| `Subscription` | `src/models/subsciption.models.js` | `subscriber` (ObjectId), `channel` (ObjectId) | `subscriber` -> `User`, `channel` -> `User` |
| `Like` | `src/models/like.model.js` | `comment` (ObjectId), `video` (ObjectId), `likedBy` (ObjectId), `tweet` (ObjectId); partial unique indexes on `{ video, likedBy }` & `{ comment, likedBy }` | `Comment`, `Video`, `User`, `Tweet` |
| `Playlist` | `src/models/playlist.model.js` | `name` (String), `description` (String), `videos` (ObjectId[]), `creator` (ObjectId), `isSystem` (Boolean), `type` (`custom\|watch-later`); partial unique index `{ creator, type }` for `watch-later` | `videos[]` -> `Video`, `creator` -> `User` |
| `VideoHeatmap` | `src/models/videoHeatmap.model.js` | `video` (ObjectId, unique, indexed), `buckets` (Number[100], default zeros), `totalSessions` (Number, default 0) | `video` -> `Video` |
| `VideoTimelineEvent` | `src/models/videoTimelineEvent.model.js` | `video` (ObjectId, indexed), `user` (ObjectId), `timestampSec` (Number, min 0), `emoji` (String, required); index `{ video, timestampSec }` | `video` -> `Video`, `user` -> `User` |
| `Tweet` *(unmounted)* | `src/models/tweet.model.js` | `content` (String), `owner` (ObjectId) | `owner` -> `User` |

---

## 2. Mounted REST API Endpoints (`src/app.js`)

### `/users` (`src/routes/user.routes.js` -> `src/controllers/user.controller.js`)
- `POST /users/register` — `upload.fields([avatar, coverImage])` -> `registerUser`
- `POST /users/login` — `LoginUser` (sets `accessToken` & `refreshToken` cookies + returns JSON tokens)
- `POST /users/logout` — `verifyJWT` -> `logoutUser`
- `POST /users/refresh-token` — `refreshAccessToken`
- `POST /users/change-password` — `verifyJWT` -> `changeCurrentPassword`
- `GET /users/get-user`, `GET /users/current-user` — `verifyJWT` -> `getCurrentUser`
- `PATCH /users/update-account` — `verifyJWT` -> `UpdateAccountDetails`
- `PATCH /users/update-avatar` — `verifyJWT`, `upload.single("avatar")` -> `UpdateUserAvatar`
- `PATCH /users/update-cover-image` — `verifyJWT`, `upload.single("coverImage")` -> `UpdateUserCover`
- `GET /users/c/:username` — `optionalVerifyJWT` -> `getUserChannelProfile` (returns `isSubscribed: false` for guests; `404` if missing; includes `videosCount`; sorts by `videosCount`/`subscribersCount`/`createdAt` to pick the canonical account if duplicate usernames exist)
- `GET /users/watch-history`, `GET /users/history` — `verifyJWT` -> `getUserWatchHistory` (ordered most-recent-first with `watchedAt` + populated video/owner)
- `DELETE /users/history/:videoId` — `verifyJWT` -> `removeFromWatchHistory`
- `DELETE /users/history` — `verifyJWT` -> `clearWatchHistory`

### `/videos` (`src/routes/video.routes.js` -> `src/controllers/video.controller.js`)
- `GET /videos/` — `getAllVideos` (query: `page`, `limit`, `sortBy`, `sortType`, `query`, `userId`)
- `POST /videos/upload` — `verifyJWT`, `upload.fields([videoFile, thumbnail])` -> `UploadVideo`
- `GET /videos/my-videos` — `verifyJWT` -> `getUserVideos`
- `GET /videos/suggestions` — `getSearchSuggestions` (query: `q`; returns `{ videos, channels }` up to 6 published videos + 3 channels with HTTPS-normalized media)
- `GET /videos/:VideoID/storyboard` — `optionalVerifyJWT` -> `getVideoStoryboard` (owner-only if `isPublished: false`)
- `POST /videos/:VideoID/storyboard/retry` — `verifyJWT` -> `retryVideoStoryboard`
- `GET /videos/:VideoID/heatmap` — `optionalVerifyJWT` -> `getVideoHeatmap` (100 smoothed normalized buckets `0..1`, `peakBucket`, `peakRatio`, `hasData`; owner-only if `isPublished: false`)
- `POST /videos/:VideoID/heatmap` — `optionalVerifyJWT` -> `recordVideoHeatmap` (accepts `{ intervals: [{ start, end }] }`, max 20 intervals, difference-array + prefix-sum atomic `$inc`)
- `GET /videos/:VideoID/timeline-events` — `optionalVerifyJWT` -> `getVideoTimelineEvents` (returns `{ reactions }`, up to 500 recent reactions sorted by `timestampSec`; owner-only if `isPublished: false`)
- `POST /videos/:VideoID/timeline-events` — `verifyJWT` -> `createVideoTimelineEvent` (whitelisted emoji, `3s` cooldown & `20`-per-user-per-video cap returning `429`, `201`)
- `GET /videos/:VideoID` — `optionalVerifyJWT` -> `getVideobyId` (includes `likesCount`, `isLiked`, `subscribersCount`, `isSubscribed`; returns `404` to non-owners if `isPublished: false`)
- `POST /videos/:VideoID/views` — `optionalVerifyJWT` -> `incrementVideoViews` (owner-only if `isPublished: false`)
- `PATCH /videos/:VideoID/update` — `verifyJWT`, `upload.single("thumbnail")` -> `UpdateVideo` (cleans up replaced Cloudinary thumbnail)
- `DELETE /videos/:VideoID/delete` — `verifyJWT` -> `deleteVideo` (cascades MongoDB `Comment`, `Like`, `Playlist`, `User.watchHistory`, `VideoHeatmap`, `VideoTimelineEvent` & cleans up Cloudinary video/thumbnail/storyboard assets)
- `PATCH /videos/:VideoID/toggle-publish` — `verifyJWT` -> `togglePublishStatus`

### `/comments` (`src/routes/comment.routes.js` -> `src/controllers/comment.controller.js`)
- `GET /comments/:videoId` — `optionalVerifyJWT` -> `getVideoComment` (includes `likesCount`, `isLiked`)
- `POST /comments/:videoId/add` — `verifyJWT` -> `AddComment`
- `PATCH /comments/:commentId/update` — `verifyJWT` -> `UpdateComment`
- `DELETE /comments/:commentId/delete` — `verifyJWT` -> `DeleteComment`

### `/subscriptions` (`src/routes/subscription.routes.js` -> `src/controllers/subscription.controller.js`)
- `GET /subscriptions/feed` — `verifyJWT` -> `getSubscriptionsFeed` (query: `page`, `limit`, `channelId`; returns subscribed `channels` + published `videos`)
- `PATCH /subscriptions/c/:channelId` — `verifyJWT` -> `toggleSubscription`
- `GET /subscriptions/c/:channelId/subscribers` — `getUserChannelSubscribers`
- `GET /subscriptions/u/:userId/subscribed` — `getSubscribedChannels`

### `/likes` (`src/routes/like.routes.js` -> `src/controllers/like.controller.js`)
- `PATCH /likes/toggle/v/:videoId` — `verifyJWT` -> `toggleVideoLike` (`{ isLiked, likesCount }`)
- `PATCH /likes/toggle/c/:commentId` — `verifyJWT` -> `toggleCommentLike` (`{ isLiked, likesCount }`)
- `GET /likes/user` — `verifyJWT` -> `getLikedVideos` (most recently liked published videos)

### `/playlists` (`src/routes/playlist.routes.js` -> `src/controllers/playlist.controller.js`)
- `POST /playlists/` — `verifyJWT` -> `createPlaylist`
- `GET /playlists/my` — `verifyJWT` -> `getMyPlaylists` (auto-provisions Watch Later & pins it first)
- `POST /playlists/watch-later/toggle/:videoId` — `verifyJWT` -> `toggleWatchLater` (`{ saved, playlistId }`)
- `GET /playlists/user/:userId` — `optionalVerifyJWT` -> `getUserPlaylists` (pins Watch Later for owner; hides system playlists from guests)
- `PATCH /playlists/add/:videoId/:playlistId` — `verifyJWT` + creator check -> `addVideoToPlaylist` (`$addToSet`)
- `PATCH /playlists/remove/:videoId/:playlistId` — `verifyJWT` + creator check -> `removeVideoFromPlaylist` (`$pull`)
- `GET /playlists/:playlistId` — `optionalVerifyJWT` -> `getPlaylistById` (ordered published `videos` + `creator`; private if `isSystem: true`)
- `PATCH /playlists/:playlistId` — `verifyJWT` + creator check -> `updatePlaylist` (`403` on system playlists)
- `DELETE /playlists/:playlistId` — `verifyJWT` + creator check -> `deletePlaylist` (`403` on system playlists)

---

## 3. Frontend Key Files (`WatchNest/src/`)

| File | Role |
| :--- | :--- |
| `utils/api.js` | Axios instance (`VITE_API_BASE` or `http://localhost:8000`, `withCredentials: true`, Bearer token interceptor) |
| `services/api.service.js` | `userService` (`getChannelProfile`, `updateAccountDetails`, `changePassword`, `updateAvatar`, `updateCoverImage`, `clearWatchHistory`), `videoService`, `commentService`, `subscriptionService`, `likeService`, `playlistService` |
| `context/AuthContext.jsx` | `AuthProvider`, `useAuth()`, `/users/current-user` bootstrap |
| `App.jsx` | Public: `/`, `/watch/:id`, `/search`, `/playlist/:id`, `/channel/:username`, `/subscriptions`, `/login`, `/register`; Protected: `/upload`, `/profile`, `/history`, `/playlists`, `/settings`; Fallback: `* -> /` |
| `pages/Watch.jsx` | `StoryboardVideoPlayer` (Plyr + fullscreen `createPortal` `#xywh` sprite preview) |

---

## 4. Environment Variables (Names Only)
- **Backend:** `PORT`, `MONGODB_URI`, `CORS_ORIGIN`, `NODE_ENV`, `ACCESS_TOKEN_SECRET`, `ACCESS_TOKEN_EXPIRY`, `REFRESH_TOKEN_SECRET`, `REFRESH_TOKEN_EXPIRY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `ENABLE_STORYBOARD`, `FFMPEG_PATH`
- **Frontend:** `VITE_API_BASE`

---

## 5. Known Codebase Drift Backlog
1. ~~**Optional Thumbnail Crash:**~~ *(Resolved)* `src/controllers/video.controller.js` (`UploadVideo`) now uses `req.files?.thumbnail?.[0]?.path` and `req.files?.videoFile?.[0]?.path`.
2. ~~**Orphaned Temp Files:**~~ *(Resolved)* Early validation errors in `registerUser` and `UploadVideo` now unlink uploaded Multer files in `./Public/temp`.
3. ~~**Cloudinary Cleanup:**~~ *(Resolved)* `UpdateVideo`, `deleteVideo`, `UpdateUserAvatar`, and `UpdateUserCover` now delete replaced/removed Cloudinary assets (`image`, `video`, `raw`) after DB success, and `deleteVideo` cascades MongoDB references.
4. ~~**Unmounted Services & Broken Models:**~~ *(Resolved)* `likeService` and `playlistService` are mounted (`/likes`, `/playlists`), and `playlist.model.js` / `like.model.js` typos are resolved.
5. ~~**Missing Frontend Routes:**~~ *(Resolved)* `/channel/:username` (`Channel.jsx`) and `/settings` (`Settings.jsx`) are registered in `App.jsx`.
6. ~~**Auth & Visibility Gaps:**~~ *(Resolved)* `optionalVerifyJWT` is attached to `GET /users/c/:username`, `GET /videos/:VideoID`, `GET /videos/:VideoID/storyboard`, and `POST /videos/:VideoID/views`; `isPublished: false` videos are restricted to their owner across video, comment, like, and playlist endpoints.