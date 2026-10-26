import { model, Schema } from "mongoose";

// one chat per buyer per listing (US-06), the seller is copied from the listing so lookups don't need a join
const conversationSchema = new Schema(
    {
        listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
        buyer: { type: Schema.Types.ObjectId, ref: "User", required: true },
        seller: { type: Schema.Types.ObjectId, ref: "User", required: true },

        // inbox ordering and preview
        lastMessageAt: { type: Date },
        lastMessagePreview: { type: String, trim: true, maxlength: 140 },

        // unread state (US-08): anything newer than a participant's lastReadAt is unread for them
        buyerLastReadAt: { type: Date },
        sellerLastReadAt: { type: Date },

        // either side can close it, e.g. after a sale or a bad exchange
        closed: { type: Boolean, default: false },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

conversationSchema.index({ listing: 1, buyer: 1 }, { unique: true });
conversationSchema.index({ buyer: 1, lastMessageAt: -1 });
conversationSchema.index({ seller: 1, lastMessageAt: -1 });

conversationSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    return ret;
};

export const Conversation = model("Conversation", conversationSchema);
