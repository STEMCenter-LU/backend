import { model, Schema } from "mongoose";

export const NOTIFICATION_TYPES = ["message", "listing-removed", "report-resolved", "review-received"] as const;
export type NotificationType = typeof NOTIFICATION_TYPES[number];

// in-app notifications (US-08), the bell and unread badge read from here
const notificationSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        type: { type: String, enum: NOTIFICATION_TYPES, required: true },
        text: { type: String, required: true, trim: true, maxlength: 200 }, // ready to show, e.g. "Ada sent you a message"

        // what it's about, whichever apply, so the frontend can link to it
        conversation: { type: Schema.Types.ObjectId, ref: "Conversation" },
        message: { type: Schema.Types.ObjectId, ref: "Message" },
        listing: { type: Schema.Types.ObjectId, ref: "Listing" },

        readAt: { type: Date }, // unset => unread
        expiresAt: { type: Date, default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) }, // 90 days
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

// unread first, newest first
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
// mongo drops old notifications on its own
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

notificationSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    delete ret.expiresAt;
    return ret;
};

export const Notification = model("Notification", notificationSchema);
