import { model, Schema } from "mongoose";

export const MESSAGE_MAX_LENGTH = 2000;

const messageSchema = new Schema(
    {
        conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
        sender: { type: Schema.Types.ObjectId, ref: "User", required: true },

        // content, text or an image or both; sanitize before storing or displaying (NFR-03)
        body: { type: String, trim: true, maxlength: MESSAGE_MAX_LENGTH },
        imageUrl: { type: String, trim: true },

        // moderation (US-11): the row stays for the report trail, toJSON hides what was said
        removed: { type: Boolean, default: false },
        removedBy: { type: Schema.Types.ObjectId, ref: "User" },
        removedAt: { type: Date },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

messageSchema.pre("validate", function () {
    if (!this.body && !this.imageUrl) this.invalidate("body", "A message needs text or an image");
});

// a conversation's messages in order
messageSchema.index({ conversation: 1, createdAt: 1 });

messageSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    if (ret.removed) {
        delete ret.body;
        delete ret.imageUrl;
    }
    return ret;
};

export const Message = model("Message", messageSchema);
