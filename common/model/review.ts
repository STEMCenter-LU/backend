import { model, Schema, type Types } from "mongoose";

// who is being rated: buyers rate sellers (US-09), sellers rate buyers (US-13)
export const REVIEW_ROLES = ["seller", "buyer"] as const;
export type ReviewRole = typeof REVIEW_ROLES[number];

// one review per person per sold listing, the listing's seller and buyer are the only ones allowed to write it
const reviewSchema = new Schema(
    {
        listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
        reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
        reviewee: { type: Schema.Types.ObjectId, ref: "User", required: true },
        revieweeRole: { type: String, enum: REVIEW_ROLES, required: true },

        rating: {
            type: Number,
            required: true,
            min: 1,
            max: 5,
            validate: {
                validator: Number.isInteger,
                message: "Rating must be a whole number from 1 to 5",
            },
        },
        comment: { type: String, trim: true, maxlength: 1000 }, // optional written review

        // moderation: hidden reviews don't count towards the user's rating
        hidden: { type: Boolean, default: false },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

// "prevents a second rating" for the same transaction
reviewSchema.index({ listing: 1, reviewer: 1 }, { unique: true });
// a profile's reviews, newest first
reviewSchema.index({ reviewee: 1, hidden: 1, createdAt: -1 });

reviewSchema.pre("validate", function () {
    if (this.reviewer && this.reviewee && this.reviewer.equals(this.reviewee)) {
        this.invalidate("reviewee", "You can't review yourself");
    }
});

// keeps User.rating (average, count) in step with the reviews, whichever way a review is saved or removed
async function updateUserRating(userId: Types.ObjectId) {
    const [stats] = await model("Review").aggregate([
        { $match: { reviewee: userId, hidden: false } },
        { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);
    await model("User").updateOne(
        { _id: userId },
        { rating: { average: stats ? Math.round(stats.average * 100) / 100 : 0, count: stats?.count ?? 0 } },
    );
}

reviewSchema.post("save", async function (doc) {
    await updateUserRating(doc.reviewee);
});
reviewSchema.post("findOneAndUpdate", async function (doc) {
    if (doc) await updateUserRating(doc.reviewee);
});
reviewSchema.post("findOneAndDelete", async function (doc) {
    if (doc) await updateUserRating(doc.reviewee);
});
reviewSchema.post("deleteOne", { document: true, query: false }, async function (doc) {
    await updateUserRating(doc.reviewee);
});

reviewSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    return ret;
};

export const Review = model("Review", reviewSchema);
