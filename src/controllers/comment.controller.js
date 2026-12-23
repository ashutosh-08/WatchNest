import { asyncHandler } from "../utils/asyncHandler.js";
import mongoose from "mongoose";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { User } from "../models/user.model.js";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";
import { Like } from "../models/like.model.js";

const toHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
};

const normalizeCommentMedia = (commentDoc) => {
    if (!commentDoc) return commentDoc;
    const comment = typeof commentDoc.toObject === "function" ? commentDoc.toObject() : { ...commentDoc };
    if (comment.ownerDetails) {
        comment.ownerDetails = {
            ...comment.ownerDetails,
            avatar: toHttps(comment.ownerDetails.avatar),
        };
    }
    if (comment.owner && typeof comment.owner === "object") {
        comment.owner = {
            ...comment.owner,
            avatar: toHttps(comment.owner.avatar),
        };
    }
    return comment;
};

//Controller to get all comments on a video

const getVideoComment = asyncHandler(async (req, res) => {
    //to get video comments we need video id from params
    const { videoId } = req.params;

    //validation for videoId
    if (!videoId?.trim()) {
        throw new ApiError(400, "Video ID is required!");
    }

    if (!mongoose.Types.ObjectId.isValid(videoId)) {
        throw new ApiError(400, "Invalid Video ID!");
    }

    const videoDetails = await Video.findById(videoId).select("owner isPublished");

    if (!videoDetails) {
        throw new ApiError(404, "Video not found!");
    }

    const isOwner = Boolean(
        videoDetails.owner &&
        req.user?._id &&
        videoDetails.owner.toString() === req.user._id.toString()
    );
    if (videoDetails.isPublished === false && !isOwner) {
        throw new ApiError(404, "Video not found or is private");
    }

    //get all comments on this video with user details
    const comments = await Comment.aggregate([
        {
            //match comments for this video
            $match: {
                video: new mongoose.Types.ObjectId(videoId)
            }
        },
        {
            //lookup to get owner details
            $lookup: {
                from: "users",
                localField: "owner",
                foreignField: "_id",
                as: "ownerDetails"
            }
        },
        {
            //unwind owner details
            $unwind: {
                path: "$ownerDetails",
                preserveNullAndEmptyArrays: true
            }
        },
        {
            //project required fields
            $project: {
                _id: 1,
                content: 1,
                createdAt: 1,
                updatedAt: 1,
                owner: 1,
                "ownerDetails.username": 1,
                "ownerDetails.avatar": 1,
                "ownerDetails.fullName": 1
            }
        },
        {
            //sort by newest first
            $sort: {
                createdAt: -1
            }
        }
    ]);

    const commentIds = comments.map((c) => c._id);
    const viewerId = req.user?._id ? new mongoose.Types.ObjectId(req.user._id) : null;
    const likeStats = commentIds.length
        ? await Like.aggregate([
              { $match: { comment: { $in: commentIds } } },
              {
                  $group: {
                      _id: "$comment",
                      likesCount: { $sum: 1 },
                      isLiked: {
                          $max: viewerId ? { $cond: [{ $eq: ["$likedBy", viewerId] }, 1, 0] } : 0,
                      },
                  },
              },
          ])
        : [];
    const likeStatsMap = new Map(
        likeStats.map((entry) => [
            entry._id.toString(),
            { likesCount: entry.likesCount, isLiked: Boolean(entry.isLiked) },
        ])
    );

    const enrichedComments = comments.map((comment) => {
        const stats = likeStatsMap.get(comment._id.toString()) || { likesCount: 0, isLiked: false };
        return {
            ...normalizeCommentMedia(comment),
            likesCount: stats.likesCount,
            isLiked: stats.isLiked,
        };
    });

    return res.status(200)
        .json(new ApiResponse(200, enrichedComments, "Comments fetched successfully!"));
});
//Add a Comment on a Video

const AddComment = asyncHandler(async (req, res) => {
    //get comment from body and videoId from params
    const { content } = req.body;
    const { videoId } = req.params;

    const userId = req.user._id;

    //validation for content
    if (!content?.trim()) {
        throw new ApiError(400, "Comment cannot be empty!");
    }

    if (!videoId?.trim()) {
        throw new ApiError(400, "Video ID is required!");
    }

    if (!mongoose.Types.ObjectId.isValid(videoId)) {
        throw new ApiError(400, "Invalid Video ID!");
    }

    const video = await Video.findById(videoId).select("owner isPublished");
    if (!video) {
        throw new ApiError(404, "Video not found!");
    }
    if (video.isPublished === false && video.owner?.toString() !== userId.toString()) {
        throw new ApiError(404, "Video not found or is private");
    }

    //create comment in db
    const comment = await Comment.create({
        content: content.trim(),
        owner: userId,
        video: videoId
    });

    //populate owner details
    await comment.populate("owner", "username avatar fullName");

    return res.status(201)
        .json(
            new ApiResponse(
                201,
                { ...normalizeCommentMedia(comment), likesCount: 0, isLiked: false },
                "Comment added successfully!"
            )
        );
});

//Update a Comment

const UpdateComment = asyncHandler(async (req, res) => {
    //get updated content from body and commentId from params
    const { content } = req.body;
    const { commentId } = req.params;

    const userId = req.user._id;

    //validation
    if (!content?.trim()) {
        throw new ApiError(400, "Comment cannot be empty!");
    }

    if (!commentId?.trim()) {
        throw new ApiError(400, "Comment ID is required!");
    }

    if (!mongoose.Types.ObjectId.isValid(commentId)) {
        throw new ApiError(400, "Invalid Comment ID!");
    }

    //check if comment exists
    const comment = await Comment.findById(commentId);
    if (!comment) {
        throw new ApiError(404, "Comment not found!");
    }

    //verify that user is the owner of the comment
    if (comment.owner.toString() !== userId.toString()) {
        throw new ApiError(403, "You can only update your own comments!");
    }

    //update the comment
    const updatedComment = await Comment.findByIdAndUpdate(
        commentId,
        { content: content.trim() },
        { new: true }
    ).populate("owner", "username avatar fullName");

    return res.status(200)
        .json(new ApiResponse(200, normalizeCommentMedia(updatedComment), "Comment updated successfully!"));
});

//Delete a Comment

const DeleteComment = asyncHandler(async (req, res) => {
    //get commentId from params
    const { commentId } = req.params;

    const userId = req.user._id;

    //validation
    if (!commentId?.trim()) {
        throw new ApiError(400, "Comment ID is required!");
    }

    if (!mongoose.Types.ObjectId.isValid(commentId)) {
        throw new ApiError(400, "Invalid Comment ID!");
    }

    //check if comment exists
    const comment = await Comment.findById(commentId);
    if (!comment) {
        throw new ApiError(404, "Comment not found!");
    }

    //verify that user is the owner of the comment
    if (comment.owner.toString() !== userId.toString()) {
        throw new ApiError(403, "You can only delete your own comments!");
    }

    //delete the comment
    await Comment.findByIdAndDelete(commentId);

    return res.status(200)
        .json(new ApiResponse(200, {}, "Comment deleted successfully!"));
});

export { getVideoComment, AddComment, UpdateComment, DeleteComment };
