import mongoose from "mongoose";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Like } from "../models/like.model.js";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";

const toHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
};

const normalizeLikedVideo = (video) => ({
    ...video,
    videoFile: toHttps(video.videoFile),
    thumbnail: toHttps(video.thumbnail),
    storyboardSpriteUrl: toHttps(video.storyboardSpriteUrl),
    storyboardVttUrl: toHttps(video.storyboardVttUrl),
    ownerDetails: video.ownerDetails
        ? {
              ...video.ownerDetails,
              avatar: toHttps(video.ownerDetails.avatar),
          }
        : undefined,
});

const toggleTargetLike = async ({ targetField, targetId, userId, Model, label }) => {
    if (!targetId?.trim() || !mongoose.Types.ObjectId.isValid(targetId)) {
        throw new ApiError(400, `Invalid ${label} ID!`);
    }

    const target = await Model.findById(targetId).select("_id owner isPublished");
    if (!target) {
        throw new ApiError(404, `${label} not found!`);
    }
    if (
        targetField === "video" &&
        target.isPublished === false &&
        target.owner?.toString() !== userId.toString()
    ) {
        throw new ApiError(404, "Video not found or is private");
    }

    const filter = { [targetField]: targetId, likedBy: userId };
    const existing = await Like.findOne(filter).select("_id");
    let isLiked = false;

    if (existing) {
        await Like.deleteOne({ _id: existing._id });
    } else {
        try {
            await Like.create(filter);
            isLiked = true;
        } catch (error) {
            if (error?.code === 11000) {
                isLiked = true;
            } else {
                throw error;
            }
        }
    }

    const likesCount = await Like.countDocuments({ [targetField]: targetId });
    return { isLiked, likesCount };
};

const toggleVideoLike = asyncHandler(async (req, res) => {
    const result = await toggleTargetLike({
        targetField: "video",
        targetId: req.params.videoId,
        userId: req.user._id,
        Model: Video,
        label: "Video",
    });

    return res.status(200).json(new ApiResponse(200, result, "Video like toggled successfully!"));
});

const toggleCommentLike = asyncHandler(async (req, res) => {
    const result = await toggleTargetLike({
        targetField: "comment",
        targetId: req.params.commentId,
        userId: req.user._id,
        Model: Comment,
        label: "Comment",
    });

    return res.status(200).json(new ApiResponse(200, result, "Comment like toggled successfully!"));
});

const getLikedVideos = asyncHandler(async (req, res) => {
    const likedVideos = await Like.aggregate([
        {
            $match: {
                likedBy: new mongoose.Types.ObjectId(req.user._id),
                video: { $type: "objectId" },
            },
        },
        { $sort: { createdAt: -1 } },
        {
            $lookup: {
                from: "videos",
                localField: "video",
                foreignField: "_id",
                as: "videoDoc",
            },
        },
        { $unwind: "$videoDoc" },
        {
            $match: {
                "videoDoc.isPublished": { $ne: false },
            },
        },
        {
            $lookup: {
                from: "users",
                localField: "videoDoc.owner",
                foreignField: "_id",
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
                _id: "$videoDoc._id",
                title: "$videoDoc.title",
                description: "$videoDoc.description",
                videoFile: "$videoDoc.videoFile",
                thumbnail: "$videoDoc.thumbnail",
                duration: "$videoDoc.duration",
                views: "$videoDoc.views",
                isPublished: "$videoDoc.isPublished",
                storyboardStatus: "$videoDoc.storyboardStatus",
                storyboardSpriteUrl: "$videoDoc.storyboardSpriteUrl",
                storyboardVttUrl: "$videoDoc.storyboardVttUrl",
                createdAt: "$videoDoc.createdAt",
                likedAt: "$createdAt",
                ownerDetails: {
                    _id: "$ownerDetails._id",
                    username: "$ownerDetails.username",
                    fullName: "$ownerDetails.fullName",
                    avatar: "$ownerDetails.avatar",
                },
            },
        },
    ]);

    return res.status(200).json(
        new ApiResponse(200, likedVideos.map(normalizeLikedVideo), "Liked videos fetched successfully!")
    );
});

export { toggleVideoLike, toggleCommentLike, getLikedVideos };
