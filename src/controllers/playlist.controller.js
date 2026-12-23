import mongoose from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Playlist } from "../models/playlist.model.js";
import { Video } from "../models/video.model.js";

const toHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
};

const assertValidId = (id, label) => {
    if (!id?.trim() || !mongoose.Types.ObjectId.isValid(id)) {
        throw new ApiError(400, `Invalid ${label} ID!`);
    }
};

const requireOwnedPlaylist = async (playlistId, userId) => {
    assertValidId(playlistId, "Playlist");
    const playlist = await Playlist.findById(playlistId);
    if (!playlist) {
        throw new ApiError(404, "Playlist not found!");
    }
    if (playlist.creator.toString() !== userId.toString()) {
        throw new ApiError(403, "You can only modify your own playlists!");
    }
    return playlist;
};

const normalizePlaylistVideo = (video) => ({
    ...video,
    videoFile: toHttps(video.videoFile),
    thumbnail: toHttps(video.thumbnail),
    ownerDetails: video.ownerDetails
        ? {
              ...video.ownerDetails,
              avatar: toHttps(video.ownerDetails.avatar),
          }
        : undefined,
});

const createPlaylist = asyncHandler(async (req, res) => {
    const trimmedName = req.body?.name?.trim() || "";
    const trimmedDescription = req.body?.description?.trim() || "";

    if (!trimmedName) {
        throw new ApiError(400, "Playlist name is required!");
    }

    const playlist = await Playlist.create({
        name: trimmedName,
        description: trimmedDescription,
        creator: req.user._id,
        videos: [],
    });

    return res.status(201).json(new ApiResponse(201, playlist, "Playlist created successfully!"));
});

const getUserPlaylists = asyncHandler(async (req, res) => {
    const { userId } = req.params;
    assertValidId(userId, "User");

    const playlists = await Playlist.aggregate([
        {
            $match: {
                creator: new mongoose.Types.ObjectId(userId),
            },
        },
        { $sort: { createdAt: -1 } },
        {
            $lookup: {
                from: "videos",
                let: { videoIds: "$videos" },
                pipeline: [
                    {
                        $match: {
                            $expr: { $in: ["$_id", "$$videoIds"] },
                            isPublished: { $ne: false },
                        },
                    },
                    {
                        $project: {
                            _id: 1,
                            thumbnail: 1,
                        },
                    },
                ],
                as: "publishedVideos",
            },
        },
        {
            $project: {
                _id: 1,
                name: 1,
                description: 1,
                creator: 1,
                createdAt: 1,
                updatedAt: 1,
                videos: {
                    $map: {
                        input: "$publishedVideos",
                        as: "v",
                        in: "$$v._id",
                    },
                },
                videosCount: { $size: "$publishedVideos" },
                coverThumbnail: {
                    $ifNull: [{ $arrayElemAt: ["$publishedVideos.thumbnail", 0] }, ""],
                },
            },
        },
    ]);

    const normalized = playlists.map((playlist) => ({
        ...playlist,
        coverThumbnail: toHttps(playlist.coverThumbnail),
    }));

    return res
        .status(200)
        .json(new ApiResponse(200, normalized, "User playlists fetched successfully!"));
});

const getPlaylistById = asyncHandler(async (req, res) => {
    const { playlistId } = req.params;
    assertValidId(playlistId, "Playlist");

    const result = await Playlist.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(playlistId),
            },
        },
        {
            $lookup: {
                from: "users",
                localField: "creator",
                foreignField: "_id",
                pipeline: [
                    {
                        $project: {
                            _id: 1,
                            username: 1,
                            fullName: 1,
                            avatar: 1,
                        },
                    },
                ],
                as: "creatorDetails",
            },
        },
        {
            $unwind: {
                path: "$creatorDetails",
                preserveNullAndEmptyArrays: true,
            },
        },
        {
            $lookup: {
                from: "videos",
                let: { videoIds: "$videos" },
                pipeline: [
                    {
                        $match: {
                            $expr: { $in: ["$_id", "$$videoIds"] },
                            isPublished: { $ne: false },
                        },
                    },
                    {
                        $lookup: {
                            from: "users",
                            localField: "owner",
                            foreignField: "_id",
                            pipeline: [
                                {
                                    $project: {
                                        _id: 1,
                                        username: 1,
                                        fullName: 1,
                                        avatar: 1,
                                    },
                                },
                            ],
                            as: "ownerDetails",
                        },
                    },
                    {
                        $unwind: {
                            path: "$ownerDetails",
                            preserveNullAndEmptyArrays: true,
                        },
                    },
                    {
                        $project: {
                            _id: 1,
                            title: 1,
                            description: 1,
                            videoFile: 1,
                            thumbnail: 1,
                            duration: 1,
                            views: 1,
                            createdAt: 1,
                            ownerDetails: 1,
                        },
                    },
                ],
                as: "videos",
            },
        },
        {
            $project: {
                _id: 1,
                name: 1,
                description: 1,
                createdAt: 1,
                updatedAt: 1,
                creator: "$creatorDetails",
                videos: 1,
            },
        },
    ]);

    if (!result || result.length === 0) {
        throw new ApiError(404, "Playlist not found!");
    }

    const playlist = result[0];
    const normalized = {
        ...playlist,
        creator: playlist.creator
            ? {
                  ...playlist.creator,
                  avatar: toHttps(playlist.creator.avatar),
              }
            : null,
        videos: Array.isArray(playlist.videos) ? playlist.videos.map(normalizePlaylistVideo) : [],
    };

    return res.status(200).json(new ApiResponse(200, normalized, "Playlist fetched successfully!"));
});

const addVideoToPlaylist = asyncHandler(async (req, res) => {
    const { videoId, playlistId } = req.params;
    assertValidId(videoId, "Video");

    const video = await Video.findById(videoId).select("_id owner isPublished");
    if (!video) {
        throw new ApiError(404, "Video not found!");
    }
    if (video.isPublished === false && video.owner?.toString() !== req.user._id.toString()) {
        throw new ApiError(404, "Video not found or is private");
    }

    await requireOwnedPlaylist(playlistId, req.user._id);

    const updated = await Playlist.findByIdAndUpdate(
        playlistId,
        { $addToSet: { videos: videoId } },
        { new: true }
    );

    return res
        .status(200)
        .json(new ApiResponse(200, updated, "Video added to playlist successfully!"));
});

const removeVideoFromPlaylist = asyncHandler(async (req, res) => {
    const { videoId, playlistId } = req.params;
    assertValidId(videoId, "Video");

    await requireOwnedPlaylist(playlistId, req.user._id);

    const updated = await Playlist.findByIdAndUpdate(
        playlistId,
        { $pull: { videos: videoId } },
        { new: true }
    );

    return res
        .status(200)
        .json(new ApiResponse(200, updated, "Video removed from playlist successfully!"));
});

const updatePlaylist = asyncHandler(async (req, res) => {
    const { playlistId } = req.params;
    const trimmedName = req.body?.name?.trim() || "";
    const trimmedDescription = req.body?.description?.trim() || "";

    if (!trimmedName) {
        throw new ApiError(400, "Playlist name is required!");
    }

    await requireOwnedPlaylist(playlistId, req.user._id);

    const updated = await Playlist.findByIdAndUpdate(
        playlistId,
        {
            name: trimmedName,
            description: trimmedDescription,
        },
        { new: true }
    );

    return res.status(200).json(new ApiResponse(200, updated, "Playlist updated successfully!"));
});

const deletePlaylist = asyncHandler(async (req, res) => {
    const { playlistId } = req.params;
    await requireOwnedPlaylist(playlistId, req.user._id);
    await Playlist.findByIdAndDelete(playlistId);

    return res.status(200).json(new ApiResponse(200, {}, "Playlist deleted successfully!"));
});

export {
    createPlaylist,
    getUserPlaylists,
    getPlaylistById,
    addVideoToPlaylist,
    removeVideoFromPlaylist,
    updatePlaylist,
    deletePlaylist,
};
