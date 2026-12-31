import mongoose from "mongoose";

const playlistSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },
        description: {
            type: String,
            default: "",
            trim: true,
        },
        videos: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Video",
            },
        ],
        creator: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        isSystem: {
            type: Boolean,
            default: false,
        },
        type: {
            type: String,
            enum: ["custom", "watch-later"],
            default: "custom",
        },
    },
    { timestamps: true }
);

playlistSchema.index(
    { creator: 1, type: 1 },
    { unique: true, partialFilterExpression: { type: "watch-later" } }
);

export const Playlist = mongoose.model("Playlist", playlistSchema);
