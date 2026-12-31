import { Video } from "../models/video.model.js";
import { Like } from "../models/like.model.js";
import { Subscription } from "../models/subsciption.models.js";
import { Comment } from "../models/comment.model.js";
import { Playlist } from "../models/playlist.model.js";
import { User } from "../models/user.model.js";
import { VideoHeatmap } from "../models/videoHeatmap.model.js";
import { VideoTimelineEvent } from "../models/videoTimelineEvent.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { uploadOnCloudinary, deleteFromCloudinary } from "../utils/cloudinary.js";
import { enqueueStoryboardGeneration, isStoryboardEnabled } from "../services/storyboard.service.js";
import mongoose from "mongoose";
import fs from "fs";

const cleanupTempFiles = (files) => {
    if (!files) return;
    Object.values(files).flat().forEach((file) => {
        if (file?.path && fs.existsSync(file.path)) {
            try {
                fs.unlinkSync(file.path);
            } catch (err) {
                console.error("[cleanup] failed to remove temp file:", file.path, err);
            }
        }
    });
};

const toHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
};

const mediaUrl = (assetOrUrl) => {
    if (!assetOrUrl) return "";
    if (typeof assetOrUrl === "string") return toHttps(assetOrUrl);
    return toHttps(assetOrUrl?.secure_url || assetOrUrl?.url || "");
};

const normalizeVideoMedia = (videoDoc) => {
    if (!videoDoc) return videoDoc;
    const video = typeof videoDoc.toObject === "function" ? videoDoc.toObject() : { ...videoDoc };
    video.videoFile = mediaUrl(video.videoFile);
    video.thumbnail = mediaUrl(video.thumbnail);
    video.storyboardSpriteUrl = mediaUrl(video.storyboardSpriteUrl);
    video.storyboardVttUrl = mediaUrl(video.storyboardVttUrl);
    video.storyboard = {
        status: video.storyboardStatus || "none",
        spriteUrl: video.storyboardSpriteUrl || "",
        vttUrl: video.storyboardVttUrl || "",
        intervalSec: video.storyboardIntervalSec || 5,
        thumbWidth: video.storyboardThumbWidth || 160,
        thumbHeight: video.storyboardThumbHeight || 90,
    };
    video.chaptersEnabled = Boolean(video.chaptersEnabled);
    video.chapters = Array.isArray(video.chapters) ? video.chapters : [];
    if (video.ownerDetails) {
        video.ownerDetails = {
            ...video.ownerDetails,
            avatar: mediaUrl(video.ownerDetails.avatar),
        };
    }
    if (video.owner && typeof video.owner === "object") {
        video.owner = {
            ...video.owner,
            avatar: mediaUrl(video.owner.avatar),
        };
    }
    return video;
};

const getValidatedVideoId = (VideoID) => {
    if (!VideoID) throw new ApiError(400, "Video ID is required!");
    if (!mongoose.Types.ObjectId.isValid(VideoID)) throw new ApiError(400, "Invalid Video ID!");
    return VideoID;
};

const parseOptionalBoolean = (value, fallback) => {
    if (value === true || value === "true") return true;
    if (value === false || value === "false") return false;
    return fallback;
};

const parseAndNormalizeChapters = (rawInput, maxDuration = 0) => {
    let list = rawInput;
    if (typeof rawInput === "string") {
        const trimmed = rawInput.trim();
        if (!trimmed) return [];
        try {
            list = JSON.parse(trimmed);
        } catch {
            return [];
        }
    }
    if (!Array.isArray(list)) return [];

    const hasMaxDuration = Number.isFinite(Number(maxDuration)) && Number(maxDuration) > 0;
    const durLimit = Number(maxDuration);
    const seenStarts = new Set();
    const normalized = [];

    for (const item of list) {
        const title = String(item?.title ?? "").trim().slice(0, 100);
        const rawStart = Number(item?.startSec);
        if (!title || !Number.isFinite(rawStart) || rawStart < 0) continue;
        const startSec = Math.floor(rawStart);
        if (hasMaxDuration && startSec >= durLimit) continue;
        if (seenStarts.has(startSec)) continue;
        seenStarts.add(startSec);
        normalized.push({ title, startSec });
    }

    normalized.sort((a, b) => a.startSec - b.startSec);
    return normalized.slice(0, 50);
};

const parseVttTimeToSeconds = (value) => {
    const text = String(value || "").trim();
    const match = text.match(/(\d{1,}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/);
    if (!match) return NaN;

    const hh = Number(match[1] || 0);
    const mm = Number(match[2] || 0);
    const ss = Number(match[3] || 0);
    const msRaw = String(match[4] || "0").slice(0, 3).padEnd(3, "0");
    const ms = Number(msRaw);

    if (![hh, mm, ss, ms].every(Number.isFinite)) return NaN;
    return hh * 3600 + mm * 60 + ss + ms / 1000;
};

const parseStoryboardCuesFromVtt = (vttText, vttUrl) => {
    const blocks = String(vttText || "")
        .split(/\r?\n\r?\n/)
        .map((block) => block.trim())
        .filter(Boolean);

    const cues = [];
    for (const block of blocks) {
        const lines = block
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean);

        const timeLine = lines.find((line) => line.includes("-->"));
        if (!timeLine) continue;
        const [startRaw, endRaw] = timeLine.split("-->").map((item) => item.trim());
        const start = parseVttTimeToSeconds(startRaw);
        const end = parseVttTimeToSeconds(endRaw);
        if (!Number.isFinite(start) || !Number.isFinite(end)) continue;

        const imageLine = lines.find((line) => !line.includes("-->") && !/^WEBVTT/i.test(line));
        if (!imageLine) continue;

        const [rawUrl, rawCoords] = imageLine.split("#xywh=");
        let resolvedUrl = rawUrl;
        try {
            resolvedUrl = new URL(rawUrl, vttUrl).toString();
        } catch {
            resolvedUrl = rawUrl;
        }

        const [x = "0", y = "0", w = "160", h = "90"] = String(rawCoords || "")
            .split(",")
            .map((item) => item.trim());

        cues.push({
            start,
            end,
            url: resolvedUrl,
            x: Number(x) || 0,
            y: Number(y) || 0,
            w: Number(w) || 160,
            h: Number(h) || 90,
        });
    }
    return cues;
};

const loadStoryboardCues = async (vttUrl) => {
    if (!vttUrl) return [];
    try {
        const response = await fetch(vttUrl);
        if (!response.ok) return [];
        const text = await response.text();
        return parseStoryboardCuesFromVtt(text, vttUrl);
    } catch (error) {
        console.error("[storyboard] failed to load cues", error);
        return [];
    }
};

// Upload Video on App
const UploadVideo = asyncHandler(async (req, res) => {
    // Get data from body
    const { title, description, isPublished, chaptersEnabled, chapters } = req.body;
    
    // Validation 
    if (!title || !description) {
        cleanupTempFiles(req.files);
        throw new ApiError(400, "Title and description are mandatory!");
    }
    
    // File upload paths
    const VideoLocalPath = req.files?.videoFile?.[0]?.path;
    const thumbnailLocalPath = req.files?.thumbnail?.[0]?.path;

    // Validation for video
    if (!VideoLocalPath) {
        cleanupTempFiles(req.files);
        throw new ApiError(400, "Video file is required!");
    }
    
    // Upload to cloudinary
    const VideoFile = await uploadOnCloudinary(VideoLocalPath);
    const thumbnailFile = await uploadOnCloudinary(thumbnailLocalPath);
    const videoFileUrl = mediaUrl(VideoFile);
    const thumbnailUrl = mediaUrl(thumbnailFile);

    // Validation check for successful upload
    if (!videoFileUrl) throw new ApiError(400, "Failed to upload video!");

    const Duration = VideoFile?.duration;
    const user = req.user._id;
    const parsedChaptersEnabled = parseOptionalBoolean(chaptersEnabled, false);
    const normalizedChapters = parseAndNormalizeChapters(chapters, Duration || 0);
    const resolvedPublished = parseOptionalBoolean(isPublished, true);

    const storyboardEnabled = isStoryboardEnabled();
    const VideoData = await Video.create({
        title,
        description,
        videoFile: videoFileUrl,
        thumbnail: thumbnailUrl || "",
        duration: Duration || 0,
        isPublished: resolvedPublished,
        owner: user,
        views: 0,
        storyboardStatus: storyboardEnabled ? "processing" : "none",
        storyboardIntervalSec: 5,
        storyboardThumbWidth: 160,
        storyboardThumbHeight: 90,
        chaptersEnabled: parsedChaptersEnabled,
        chapters: normalizedChapters,
    });

    if (storyboardEnabled) {
        try {
            await enqueueStoryboardGeneration({
                videoId: VideoData._id.toString(),
                sourceVideoUrl: videoFileUrl,
                intervalSec: 5,
                durationSec: Duration || 0,
            });
        } catch (error) {
            console.error(`[storyboard] enqueue failed for video=${VideoData._id}`, error);
            await Video.findByIdAndUpdate(VideoData._id, {
                $set: { storyboardStatus: "failed" },
            });
            VideoData.storyboardStatus = "failed";
        }
    }

    return res.status(201)
        .json(new ApiResponse(201, normalizeVideoMedia(VideoData), "Video Uploaded Successfully!"));
})


// Get video by ID with owner details
const getVideobyId = asyncHandler(async (req, res) => {
    const VideoID = req.params.VideoID;
    
    if (!VideoID) throw new ApiError(400, "Video ID is required!");

    if (!mongoose.Types.ObjectId.isValid(VideoID)) throw new ApiError(400, "Invalid Video ID!");
    
    const video = await Video.aggregate([
        {
            $match: {
                _id: new mongoose.Types.ObjectId(VideoID)
            }
        },
        {
            $lookup: {
                from: "users",
                localField: "owner",
                foreignField: "_id",
                as: "ownerDetails"
            }
        },
        {
            $unwind: {
                path: "$ownerDetails",
                preserveNullAndEmptyArrays: true
            }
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
                isPublished: 1,
                chaptersEnabled: 1,
                chapters: 1,
                storyboardStatus: 1,
                storyboardSpriteUrl: 1,
                storyboardVttUrl: 1,
                storyboardIntervalSec: 1,
                storyboardThumbWidth: 1,
                storyboardThumbHeight: 1,
                createdAt: 1,
                "ownerDetails._id": 1,
                "ownerDetails.username": 1,
                "ownerDetails.avatar": 1,
                "ownerDetails.fullName": 1
            }
        }
    ]);

    if (!video || video.length === 0) throw new ApiError(404, "Video not found!");

    const ownerId = video[0]?.ownerDetails?._id;
    const isOwner = Boolean(
        ownerId && req.user?._id && ownerId.toString() === req.user._id.toString()
    );
    if (video[0].isPublished === false && !isOwner) {
        throw new ApiError(404, "Video not found or is private");
    }
    const [likesCount, likedDoc, subscribersCount, subscribedDoc] = await Promise.all([
        Like.countDocuments({ video: VideoID }),
        req.user?._id
            ? Like.findOne({ video: VideoID, likedBy: req.user._id }).select("_id").lean()
            : Promise.resolve(null),
        ownerId ? Subscription.countDocuments({ channel: ownerId }) : Promise.resolve(0),
        ownerId && req.user?._id
            ? Subscription.findOne({ channel: ownerId, subscriber: req.user._id }).select("_id").lean()
            : Promise.resolve(null),
    ]);

    const normalizedVideo = normalizeVideoMedia(video[0]);
    if (normalizedVideo.ownerDetails) {
        normalizedVideo.ownerDetails.subscribersCount = subscribersCount;
    }

    const videoPayload = {
        ...normalizedVideo,
        likesCount,
        isLiked: Boolean(likedDoc),
        subscribersCount,
        isSubscribed: Boolean(subscribedDoc),
    };

    return res.status(200)
        .json(new ApiResponse(200, videoPayload, "Video Fetched Successfully!"));
});


// Update Video metadata (description, title, thumbnail)
const UpdateVideo = asyncHandler(async (req, res) => {
    const VideoID = req.params.VideoID;

    if (!VideoID) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw new ApiError(400, "Video ID is required!");
    }

    if (!mongoose.Types.ObjectId.isValid(VideoID)) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw new ApiError(400, "Invalid Video ID!");
    }

    const { description, title, isPublished, chaptersEnabled, chapters } = req.body;
    const trimmedTitle = String(title ?? "").trim();

    if (!trimmedTitle) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw new ApiError(400, "Title is required!");
    }

    const video = await Video.findById(VideoID);
    if (!video) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw new ApiError(404, "Video not found!");
    }
    
    if (video.owner.toString() !== req.user._id.toString()) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw new ApiError(403, "You can only update your own videos!");
    }

    const previousThumbnail = video.thumbnail;
    let updatedFields = {
        title: trimmedTitle,
        description: String(description ?? "").trim(),
    };

    if (isPublished !== undefined) {
        updatedFields.isPublished = parseOptionalBoolean(isPublished, video.isPublished);
    }

    if (chaptersEnabled !== undefined) {
        updatedFields.chaptersEnabled = parseOptionalBoolean(chaptersEnabled, Boolean(video.chaptersEnabled));
    }

    if (chapters !== undefined) {
        updatedFields.chapters = parseAndNormalizeChapters(chapters, video.duration || 0);
    }

    if (req.file?.path) {
        const thumbnailLocalPath = req.file.path;
        const cloudinaryLink = await uploadOnCloudinary(thumbnailLocalPath);
        const secureThumbnail = mediaUrl(cloudinaryLink);

        if (!secureThumbnail) throw new ApiError(400, "Failed to upload thumbnail!");
        
        updatedFields.thumbnail = secureThumbnail;
    }

    const updatedVideo = await Video.findByIdAndUpdate(VideoID, {
        $set: updatedFields
    }, { new: true });

    if (updatedFields.thumbnail && previousThumbnail && previousThumbnail !== updatedFields.thumbnail) {
        await deleteFromCloudinary(previousThumbnail, "image");
    }
    
    return res.status(200)
        .json(new ApiResponse(200, normalizeVideoMedia(updatedVideo), "Video Updated Successfully!"));
});

const deleteVideo = asyncHandler(async (req, res) => {
    const VideoID = req.params.VideoID;
    
    if (!VideoID) throw new ApiError(400, "Video ID is required!");

    if (!mongoose.Types.ObjectId.isValid(VideoID)) throw new ApiError(400, "Invalid Video ID!");

    const video = await Video.findById(VideoID);
    
    if (!video) throw new ApiError(404, "Video not found!");

    if (video.owner.toString() !== req.user._id.toString()) {
        throw new ApiError(403, "You can only delete your own videos!");
    }

    const commentIds = await Comment.find({ video: VideoID }).distinct("_id");
    const likeFilter = commentIds.length
        ? { $or: [{ video: VideoID }, { comment: { $in: commentIds } }] }
        : { video: VideoID };

    await Promise.all([
        Video.findByIdAndDelete(VideoID),
        Like.deleteMany(likeFilter),
        Comment.deleteMany({ video: VideoID }),
        Playlist.updateMany({ videos: VideoID }, { $pull: { videos: VideoID } }),
        User.updateMany(
            { watchHistory: VideoID },
            {
                $pull: {
                    watchHistory: VideoID,
                    watchHistoryTimestamps: { video: new mongoose.Types.ObjectId(VideoID) },
                },
            }
        ),
        VideoHeatmap.deleteOne({ video: VideoID }),
        VideoTimelineEvent.deleteMany({ video: VideoID }),
    ]);

    const cleanupTargets = [
        { url: video.videoFile, type: "video" },
        { url: video.thumbnail, type: "image" },
        { url: video.storyboardSpriteUrl, type: "image" },
        { url: video.storyboardVttUrl, type: "raw" },
    ].filter((item) => Boolean(item.url));

    if (cleanupTargets.length > 0) {
        await Promise.allSettled(
            cleanupTargets.map((item) => deleteFromCloudinary(item.url, item.type))
        );
    }

    return res.status(200)
        .json(new ApiResponse(200, {}, "Video Deleted Successfully!"));
});

// Toggle video publish status
const togglePublishStatus = asyncHandler(async (req, res) => {
    const VideoID = req.params.VideoID;

    if (!VideoID) throw new ApiError(400, "Video ID is required!");

    if (!mongoose.Types.ObjectId.isValid(VideoID)) throw new ApiError(400, "Invalid Video ID!");

    const video = await Video.findById(VideoID);

    if (!video) throw new ApiError(404, "Video not found!");

    // Verify ownership
    if (video.owner.toString() !== req.user._id.toString()) {
        throw new ApiError(403, "You can only toggle publish status of your own videos!");
    }

    let toggle = video?.isPublished;
    
    if (toggle == null) throw new ApiError(500, "Toggle is NULL");

    toggle = !toggle;

    const VideoData = await Video.findByIdAndUpdate(VideoID, {
        $set: {
            isPublished: toggle
        }
    }, { new: true });

    return res.status(200)
        .json(new ApiResponse(200, VideoData, `Publish status is ${VideoData?.isPublished}`));
});

// Get all videos with pagination and search
const getAllVideos = asyncHandler(async(req,res)=>{
    const {page = 1, limit = 10, sortBy = 'createdAt', sortType = 'desc', query = '', userId = ''} = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 10);

    const filter = {
        isPublished: { $ne: false }
    };

    if (query?.trim()) {
        filter.$or = [
            { title: { $regex: query.trim(), $options: 'i' } },
            { description: { $regex: query.trim(), $options: 'i' } }
        ];
    }

    if (userId?.trim()) {
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            throw new ApiError(400, "Invalid User ID!");
        }
        filter.owner = new mongoose.Types.ObjectId(userId);
    }

    // Build sort object
    const sortObject = {};
    sortObject[sortBy] = sortType === 'asc' ? 1 : -1;

    const videos = await Video.aggregate([
        {
            $match: filter
        },
        {
            $lookup: {
                from: "users",
                localField: "owner",
                foreignField: "_id",
                as: "ownerDetails"
            }
        },
        {
            $unwind: {
                path: "$ownerDetails",
                preserveNullAndEmptyArrays: true
            }
        },
        {
            $sort: sortObject
        },
        {
            $skip: (pageNum - 1) * limitNum
        },
        {
            $limit: limitNum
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
                isPublished: 1,
                chaptersEnabled: 1,
                chapters: 1,
                storyboardStatus: 1,
                storyboardSpriteUrl: 1,
                storyboardVttUrl: 1,
                storyboardIntervalSec: 1,
                storyboardThumbWidth: 1,
                storyboardThumbHeight: 1,
                createdAt: 1,
                "ownerDetails._id": 1,
                "ownerDetails.username": 1,
                "ownerDetails.avatar": 1,
                "ownerDetails.fullName": 1
            }
        }
    ]);

    const totalVideos = await Video.countDocuments({ ...filter });

    return res.status(200)
    .json(new ApiResponse(200, {
        videos: videos.map(normalizeVideoMedia),
        totalVideos,
        page: pageNum,
        totalPages: Math.ceil(totalVideos / limitNum)
    }, "Videos fetched successfully!"))
})

// Get videos by specific user
const getUserVideos = asyncHandler(async(req,res)=>{
    const userId = req.user._id;
    const {page = 1, limit = 10} = req.query;

    if(!userId) throw new ApiError(400, "User ID is required!");

    const videos = await Video.aggregate([
        {
            $match: {
                owner: new mongoose.Types.ObjectId(userId)
            }
        },
        {
            $sort: { createdAt: -1 }
        },
        {
            $skip: (page - 1) * parseInt(limit)
        },
        {
            $limit: parseInt(limit)
        },
        {
            $lookup: {
                from: "users",
                localField: "owner",
                foreignField: "_id",
                as: "ownerDetails"
            }
        },
        {
            $unwind: {
                path: "$ownerDetails",
                preserveNullAndEmptyArrays: true
            }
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
                isPublished: 1,
                chaptersEnabled: 1,
                chapters: 1,
                storyboardStatus: 1,
                storyboardSpriteUrl: 1,
                storyboardVttUrl: 1,
                storyboardIntervalSec: 1,
                storyboardThumbWidth: 1,
                storyboardThumbHeight: 1,
                createdAt: 1,
                "ownerDetails._id": 1,
                "ownerDetails.username": 1,
                "ownerDetails.avatar": 1
            }
        }
    ]);

    const totalVideos = await Video.countDocuments({ owner: userId });

    return res.status(200)
    .json(new ApiResponse(200, {
        videos: videos.map(normalizeVideoMedia),
        totalVideos,
        page: parseInt(page),
        totalPages: Math.ceil(totalVideos / parseInt(limit))
    }, "User videos fetched successfully!"))
})

// Increment video views
const incrementVideoViews = asyncHandler(async(req,res)=>{
    const {VideoID} = req.params;

    if(!VideoID) throw new ApiError(400, "Video ID is required!");

    if(!mongoose.Types.ObjectId.isValid(VideoID)) throw new ApiError(400, "Invalid Video ID!");

    const existingVideo = await Video.findById(VideoID).select("isPublished owner");
    if(!existingVideo) throw new ApiError(404, "Video not found!");

    const isOwner = Boolean(
        existingVideo.owner &&
        req.user?._id &&
        existingVideo.owner.toString() === req.user._id.toString()
    );
    if (existingVideo.isPublished === false && !isOwner) {
        throw new ApiError(404, "Video not found or is private");
    }

    const video = await Video.findByIdAndUpdate(
        VideoID,
        {
            $inc: { views: 1 }
        },
        { new: true }
    );

    if (req.user?._id) {
        const videoObjId = new mongoose.Types.ObjectId(VideoID);
        await User.updateOne(
            { _id: req.user._id },
            {
                $pull: {
                    watchHistory: videoObjId,
                    watchHistoryTimestamps: { video: videoObjId },
                },
            }
        );
        await User.updateOne(
            { _id: req.user._id },
            {
                $push: {
                    watchHistory: { $each: [videoObjId], $position: 0, $slice: 200 },
                    watchHistoryTimestamps: {
                        $each: [{ video: videoObjId, watchedAt: new Date() }],
                        $position: 0,
                        $slice: 200,
                    },
                },
            }
        );
    }

    return res.status(200)
    .json(new ApiResponse(200, normalizeVideoMedia(video), "View count incremented!"))
})

const getVideoStoryboard = asyncHandler(async (req, res) => {
    const VideoID = getValidatedVideoId(req.params.VideoID);
    const video = await Video.findById(VideoID).select(
        "owner isPublished storyboardStatus storyboardSpriteUrl storyboardVttUrl storyboardIntervalSec storyboardThumbWidth storyboardThumbHeight"
    );

    if (!video) throw new ApiError(404, "Video not found!");

    const isOwner = Boolean(
        video.owner &&
        req.user?._id &&
        video.owner.toString() === req.user._id.toString()
    );
    if (video.isPublished === false && !isOwner) {
        throw new ApiError(404, "Video not found or is private");
    }

    const normalized = normalizeVideoMedia(video);
    const cues =
        normalized?.storyboard?.status === "ready" && normalized?.storyboard?.vttUrl
            ? await loadStoryboardCues(normalized.storyboard.vttUrl)
            : [];

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                ...normalized.storyboard,
                cues,
            },
            "Storyboard status fetched successfully!"
        )
    );
});

const retryVideoStoryboard = asyncHandler(async (req, res) => {
    const VideoID = getValidatedVideoId(req.params.VideoID);

    if (!isStoryboardEnabled()) {
        throw new ApiError(503, "Storyboard feature is disabled");
    }

    const video = await Video.findById(VideoID).select(
        "owner videoFile duration storyboardIntervalSec storyboardThumbWidth storyboardThumbHeight"
    );
    if (!video) throw new ApiError(404, "Video not found!");

    if (video.owner.toString() !== req.user._id.toString()) {
        throw new ApiError(403, "You can only retry storyboard for your own videos!");
    }

    const intervalSec = Number(video.storyboardIntervalSec) || 5;
    await Video.findByIdAndUpdate(VideoID, {
        $set: {
            storyboardStatus: "processing",
            storyboardSpriteUrl: "",
            storyboardVttUrl: "",
            storyboardIntervalSec: intervalSec,
            storyboardThumbWidth: Number(video.storyboardThumbWidth) || 160,
            storyboardThumbHeight: Number(video.storyboardThumbHeight) || 90,
        },
    });

    await enqueueStoryboardGeneration({
        videoId: video._id.toString(),
        sourceVideoUrl: mediaUrl(video.videoFile),
        intervalSec,
        durationSec: Number(video.duration) || 0,
    });

    return res.status(202).json(
        new ApiResponse(
            202,
            { videoId: video._id, storyboardStatus: "processing", storyboardIntervalSec: intervalSec },
            "Storyboard regeneration queued"
        )
    );
});

const getVideoHeatmap = asyncHandler(async (req, res) => {
    const VideoID = getValidatedVideoId(req.params.VideoID);

    const video = await Video.findById(VideoID).select("owner isPublished");
    if (!video) throw new ApiError(404, "Video not found!");

    if (video.isPublished === false) {
        const isOwner = req.user?._id && video.owner?.toString() === req.user._id.toString();
        if (!isOwner) {
            throw new ApiError(404, "Video not found or is private");
        }
    }

    const doc = await VideoHeatmap.findOne({ video: VideoID }).lean();
    const raw =
        Array.isArray(doc?.buckets) && doc.buckets.length === 100
            ? doc.buckets
            : Array(100).fill(0);

    const hasRawData = raw.some((val) => Number(val) > 0);
    if (!hasRawData) {
        return res.status(200).json(
            new ApiResponse(
                200,
                { buckets: Array(100).fill(0), peakBucket: 0, peakRatio: 0, hasData: false },
                "Video heatmap fetched successfully"
            )
        );
    }

    const smoothed = raw.map((_, index) => {
        const prev = Number(raw[index > 0 ? index - 1 : index]) || 0;
        const curr = Number(raw[index]) || 0;
        const next = Number(raw[index < 99 ? index + 1 : index]) || 0;
        return prev * 0.25 + curr * 0.5 + next * 0.25;
    });

    const maxVal = Math.max(...smoothed);
    if (!Number.isFinite(maxVal) || maxVal <= 0) {
        return res.status(200).json(
            new ApiResponse(
                200,
                { buckets: Array(100).fill(0), peakBucket: 0, peakRatio: 0, hasData: false },
                "Video heatmap fetched successfully"
            )
        );
    }

    const buckets = smoothed.map((val) => Number((val / maxVal).toFixed(4)));
    let peakBucket = 0;
    for (let i = 1; i < smoothed.length; i++) {
        if (smoothed[i] > smoothed[peakBucket]) {
            peakBucket = i;
        }
    }

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                buckets,
                peakBucket,
                peakRatio: Number((peakBucket / 99).toFixed(4)),
                hasData: true,
            },
            "Video heatmap fetched successfully"
        )
    );
});

const recordVideoHeatmap = asyncHandler(async (req, res) => {
    const VideoID = getValidatedVideoId(req.params.VideoID);

    const video = await Video.findById(VideoID).select("owner isPublished");
    if (!video) throw new ApiError(404, "Video not found!");

    if (video.isPublished === false) {
        const isOwner = req.user?._id && video.owner?.toString() === req.user._id.toString();
        if (!isOwner) {
            throw new ApiError(404, "Video not found or is private");
        }
    }

    const rawIntervals = req.body?.intervals;
    if (!Array.isArray(rawIntervals)) {
        throw new ApiError(400, "intervals array is required");
    }

    const diff = new Int32Array(101);
    let validCount = 0;

    for (const item of rawIntervals.slice(0, 20)) {
        const rawStart = Number(item?.start);
        const rawEnd = Number(item?.end);
        if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;

        let start = Math.max(0, Math.min(99, Math.trunc(rawStart)));
        let end = Math.max(0, Math.min(99, Math.trunc(rawEnd)));
        if (start > end) {
            const temp = start;
            start = end;
            end = temp;
        }

        diff[start] += 1;
        diff[end + 1] -= 1;
        validCount += 1;
    }

    if (validCount === 0) {
        return res.status(200).json(
            new ApiResponse(200, { recorded: false }, "No valid heatmap intervals")
        );
    }

    const incPayload = { totalSessions: 1 };
    let running = 0;
    for (let i = 0; i < 100; i++) {
        running += diff[i];
        if (running > 0) {
            incPayload[`buckets.${i}`] = running;
        }
    }

    try {
        await VideoHeatmap.updateOne(
            { video: VideoID },
            { $setOnInsert: { video: VideoID, buckets: Array(100).fill(0), totalSessions: 0 } },
            { upsert: true }
        );
    } catch (err) {
        if (err?.code !== 11000) throw err;
    }

    await VideoHeatmap.findOneAndUpdate(
        { video: VideoID },
        { $inc: incPayload },
        { new: true }
    );

    return res.status(200).json(
        new ApiResponse(200, { recorded: true }, "Video heatmap updated successfully")
    );
});

const ALLOWED_TIMELINE_EMOJIS = new Set(["🔥", "😂", "😮", "👏", "❤️", "🤯"]);

const getVideoTimelineEvents = asyncHandler(async (req, res) => {
    const VideoID = getValidatedVideoId(req.params.VideoID);

    const video = await Video.findById(VideoID).select("owner isPublished");
    if (!video) throw new ApiError(404, "Video not found!");

    if (video.isPublished === false) {
        const isOwner = req.user?._id && video.owner?.toString() === req.user._id.toString();
        if (!isOwner) {
            throw new ApiError(404, "Video not found or is private");
        }
    }

    const reactions = await VideoTimelineEvent.find({
        video: VideoID,
        emoji: { $ne: "" },
    })
        .sort({ createdAt: -1 })
        .limit(500)
        .select("timestampSec emoji user createdAt")
        .lean();

    reactions.sort((a, b) => Number(a.timestampSec || 0) - Number(b.timestampSec || 0));

    return res.status(200).json(
        new ApiResponse(
            200,
            { reactions },
            "Timeline reactions fetched successfully"
        )
    );
});

const createVideoTimelineEvent = asyncHandler(async (req, res) => {
    const VideoID = getValidatedVideoId(req.params.VideoID);

    const video = await Video.findById(VideoID).select("owner isPublished");
    if (!video) throw new ApiError(404, "Video not found!");

    if (video.isPublished === false) {
        const isOwner = req.user?._id && video.owner?.toString() === req.user._id.toString();
        if (!isOwner) {
            throw new ApiError(404, "Video not found or is private");
        }
    }

    const rawTimestamp = Number(req.body?.timestampSec);
    if (!Number.isFinite(rawTimestamp)) {
        throw new ApiError(400, "Valid timestampSec is required");
    }
    const timestampSec = Math.max(0, Number(rawTimestamp.toFixed(2)));

    const emoji = String(req.body?.emoji || "").trim();
    if (!ALLOWED_TIMELINE_EMOJIS.has(emoji)) {
        throw new ApiError(400, "Invalid reaction emoji");
    }

    const [latestEvent, userEventCount] = await Promise.all([
        VideoTimelineEvent.findOne({ video: VideoID, user: req.user._id })
            .sort({ createdAt: -1 })
            .select("createdAt")
            .lean(),
        VideoTimelineEvent.countDocuments({ video: VideoID, user: req.user._id }),
    ]);

    if (latestEvent?.createdAt) {
        const elapsedMs = Date.now() - new Date(latestEvent.createdAt).getTime();
        if (elapsedMs < 3000) {
            throw new ApiError(429, "Slow down — wait a moment before reacting again");
        }
    }

    if (userEventCount >= 20) {
        throw new ApiError(429, "You have reached the reaction limit for this video");
    }

    const created = await VideoTimelineEvent.create({
        video: VideoID,
        user: req.user._id,
        timestampSec,
        emoji,
    });

    return res.status(201).json(
        new ApiResponse(201, created, "Timeline reaction created successfully")
    );
});

const getSearchSuggestions = asyncHandler(async (req, res) => {
    const rawQuery = String(req.query?.q || "").trim().slice(0, 100);
    if (!rawQuery) {
        return res
            .status(200)
            .json(new ApiResponse(200, { videos: [], channels: [] }, "Search suggestions fetched"));
    }

    const escaped = rawQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");

    const [rawVideos, rawChannels] = await Promise.all([
        Video.find({
            isPublished: { $ne: false },
            $or: [{ title: regex }, { description: regex }],
        })
            .sort({ views: -1, createdAt: -1 })
            .limit(6)
            .select("_id title thumbnail duration views owner")
            .populate("owner", "username fullName avatar")
            .lean(),
        User.find({
            $or: [{ username: regex }, { fullName: regex }],
        })
            .sort({ createdAt: 1 })
            .limit(3)
            .select("_id username fullName avatar")
            .lean(),
    ]);

    const videos = rawVideos.map((v) => ({
        _id: v._id,
        title: v.title || "",
        thumbnail: mediaUrl(v.thumbnail),
        duration: Number(v.duration) || 0,
        views: Number(v.views) || 0,
        owner: v.owner
            ? {
                  _id: v.owner._id,
                  username: v.owner.username || "",
                  fullName: v.owner.fullName || "",
                  avatar: mediaUrl(v.owner.avatar),
              }
            : null,
    }));

    const channels = rawChannels.map((c) => ({
        _id: c._id,
        username: c.username || "",
        fullName: c.fullName || "",
        avatar: mediaUrl(c.avatar),
    }));

    return res
        .status(200)
        .json(new ApiResponse(200, { videos, channels }, "Search suggestions fetched"));
});

export {
    UploadVideo,
    getVideobyId,
    UpdateVideo,
    deleteVideo,
    togglePublishStatus,
    getAllVideos,
    getUserVideos,
    incrementVideoViews,
    getVideoStoryboard,
    retryVideoStoryboard,
    getVideoHeatmap,
    recordVideoHeatmap,
    getVideoTimelineEvents,
    createVideoTimelineEvent,
    getSearchSuggestions,
}
