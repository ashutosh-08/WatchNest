import { Router } from "express";
import { optionalVerifyJWT, verifyJWT } from "../middlewares/auth.middleware.js";
import {
    createPlaylist,
    getMyPlaylists,
    getUserPlaylists,
    getPlaylistById,
    addVideoToPlaylist,
    removeVideoFromPlaylist,
    toggleWatchLater,
    updatePlaylist,
    deletePlaylist,
} from "../controllers/playlist.controller.js";

const router = Router();

router.route("/").post(verifyJWT, createPlaylist);
router.route("/my").get(verifyJWT, getMyPlaylists);
router.route("/watch-later/toggle/:videoId").post(verifyJWT, toggleWatchLater);
router.route("/user/:userId").get(optionalVerifyJWT, getUserPlaylists);
router.route("/add/:videoId/:playlistId").patch(verifyJWT, addVideoToPlaylist);
router.route("/remove/:videoId/:playlistId").patch(verifyJWT, removeVideoFromPlaylist);
router
    .route("/:playlistId")
    .get(optionalVerifyJWT, getPlaylistById)
    .patch(verifyJWT, updatePlaylist)
    .delete(verifyJWT, deletePlaylist);

export default router;
