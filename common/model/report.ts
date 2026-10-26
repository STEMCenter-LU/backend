import { model, Schema } from "mongoose";

// what can be reported (US-11): a chat message, a whole listing, one image on a listing, or a user
export const REPORT_TARGETS = ["Message", "Listing", "User"] as const;
export type ReportTarget = typeof REPORT_TARGETS[number];

export const REPORT_REASONS = ["spam", "scam", "harassment", "inappropriate", "prohibited-item", "fake-listing", "other"] as const;
export type ReportReason = typeof REPORT_REASONS[number];

// open => in the moderation queue, actioned => content removed or user suspended, dismissed => nothing wrong
export const REPORT_STATUSES = ["open", "reviewing", "actioned", "dismissed"] as const;
export type ReportStatus = typeof REPORT_STATUSES[number];

const reportSchema = new Schema(
    {
        reporter: { type: Schema.Types.ObjectId, ref: "User", required: true },

        // the reported content, target's model is picked by targetType
        targetType: { type: String, enum: REPORT_TARGETS, required: true },
        target: { type: Schema.Types.ObjectId, refPath: "targetType", required: true },
        imageUrl: { type: String, trim: true }, // a single listing image, when only that is reported
        targetOwner: { type: Schema.Types.ObjectId, ref: "User" }, // who posted it, so repeat offenders show up

        reason: { type: String, enum: REPORT_REASONS, required: true },
        details: { type: String, trim: true, maxlength: 1000 },

        // moderation queue
        status: { type: String, enum: REPORT_STATUSES, default: "open" },
        reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
        reviewedAt: { type: Date },
        resolutionNote: { type: String, trim: true, maxlength: 1000 },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

reportSchema.pre("validate", function () {
    if (this.imageUrl && this.targetType !== "Listing") this.invalidate("imageUrl", "Only listing images can be reported on their own");
});

// moderation queue, oldest open first
reportSchema.index({ status: 1, createdAt: 1 });
// one open report per person per piece of content
reportSchema.index(
    { reporter: 1, targetType: 1, target: 1, imageUrl: 1 },
    { unique: true, partialFilterExpression: { status: { $in: ["open", "reviewing"] } } },
);
reportSchema.index({ targetOwner: 1, createdAt: -1 });

reportSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    return ret;
};

export const Report = model("Report", reportSchema);
