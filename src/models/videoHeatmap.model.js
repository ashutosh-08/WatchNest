import mongoose, { Schema } from "mongoose";

const videoHeatmapSchema = new Schema(
    {
        video: {
            type: Schema.Types.ObjectId,
            ref: "Video",
            required: true,
            unique: true,
            index: true,
        },
        buckets: {
            type: [Number],
            default: () => Array(100).fill(0),
        },
        totalSessions: {
            type: Number,
            default: 0,
        },
    },
    { timestamps: true }
);

export const VideoHeatmap = mongoose.model("VideoHeatmap", videoHeatmapSchema);
