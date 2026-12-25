import mongoose, { Schema } from "mongoose";

const videoTimelineEventSchema = new Schema(
    {
        video: {
            type: Schema.Types.ObjectId,
            ref: "Video",
            required: true,
            index: true,
        },
        user: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        timestampSec: {
            type: Number,
            required: true,
            min: 0,
        },
        emoji: {
            type: String,
            required: true,
        },
    },
    { timestamps: true }
);

videoTimelineEventSchema.index({ video: 1, timestampSec: 1 });

export const VideoTimelineEvent = mongoose.model("VideoTimelineEvent", videoTimelineEventSchema);
