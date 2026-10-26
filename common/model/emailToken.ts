import { model, Schema } from "mongoose";

export const EMAIL_TOKEN_PURPOSES = ["verify-email", "reset-password"] as const;
export type EmailTokenPurpose = typeof EMAIL_TOKEN_PURPOSES[number];

// single-use tokens sent in email links, only the hash is stored
const emailTokenSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        purpose: { type: String, enum: EMAIL_TOKEN_PURPOSES, required: true },
        tokenHash: { type: String, required: true, unique: true },
        expiresAt: { type: Date, required: true },
    },
    {
        timestamps: true,
    },
);

// mongo drops expired tokens on its own
emailTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailToken = model("EmailToken", emailTokenSchema);
