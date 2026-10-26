import { model, Schema } from "mongoose";

// one row per signed-in device, deleting it (logout) revokes the token straight away
const sessionSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        tokenHash: { type: String, required: true, unique: true }, // sha-256 of the token, the token itself is never stored
        expiresAt: { type: Date, required: true },
    },
    {
        timestamps: true,
    },
);

// mongo drops expired sessions on its own
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = model("Session", sessionSchema);
