import { model, Schema } from "mongoose";

export const LISTING_CATEGORIES = ["textbook", "notes", "lab-equipment", "calculator", "electronics", "supplies", "other"] as const;
export type ListingCategory = typeof LISTING_CATEGORIES[number];

export const LISTING_CONDITIONS = ["new", "like-new", "good", "fair", "poor"] as const;
export type ListingCondition = typeof LISTING_CONDITIONS[number];

// active => shown in the marketplace, reserved => a buyer is lined up, sold => a finished transaction (ratings unlock),
// deleted => removed by its seller (US-04), removed => taken down by a moderator (US-11)
// sold, deleted and removed are kept rather than dropped, so seller profiles can show previous listings (US-12)
export const LISTING_STATUSES = ["active", "reserved", "sold", "deleted", "removed"] as const;
export type ListingStatus = typeof LISTING_STATUSES[number];

export const LISTING_MAX_IMAGES = 8;

const listingSchema = new Schema(
    {
        seller: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },

        // item
        title: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
        description: { type: String, trim: true, maxlength: 2000 },
        category: { type: String, enum: LISTING_CATEGORIES, required: true },
        condition: { type: String, enum: LISTING_CONDITIONS, required: true },
        priceCents: {
            type: Number,
            required: true,
            min: 0, // 0 => free
            max: 1_000_000, // $10,000
            validate: {
                validator: Number.isInteger,
                message: "Price must be a whole number of cents",
            },
        },
        isbn: { type: String, trim: true, match: [/^(?:\d{9}[\dX]|\d{13})$/, "Invalid ISBN"] }, // textbooks, digits only
        images: {
            type: [
                {
                    url: { type: String, required: true, trim: true },
                    alt: { type: String, trim: true, maxlength: 200 },
                    removed: { type: Boolean, default: false }, // a moderator took this one image down (US-11)
                },
            ],
            validate: {
                validator: (v: unknown[]) => v.length <= LISTING_MAX_IMAGES,
                message: `A listing can have at most ${LISTING_MAX_IMAGES} images`,
            },
        },

        // academics, for filtering (US-07); school is copied from the seller so a marketplace never mixes schools
        school: { type: String, ref: "School", required: true },
        programs: [{ type: String, ref: "Program" }],
        courses: [{ type: String, ref: "Course" }],

        // lifecycle
        status: { type: String, enum: LISTING_STATUSES, default: "active" },
        buyer: { type: Schema.Types.ObjectId, ref: "User" }, // set when sold, the pair that can rate each other (US-09, US-13)
        soldAt: { type: Date },
        deletedAt: { type: Date },

        // moderation
        removedBy: { type: Schema.Types.ObjectId, ref: "User" },
        removedAt: { type: Date },
        removalReason: { type: String, trim: true, maxlength: 500 },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

// marketplace: newest active listings at a school, then narrowed by program/course
listingSchema.index({ school: 1, status: 1, createdAt: -1 });
listingSchema.index({ school: 1, status: 1, programs: 1 });
listingSchema.index({ school: 1, status: 1, courses: 1 });
// seller profile: current and previous listings
listingSchema.index({ seller: 1, status: 1, createdAt: -1 });
// keyword search (US-05), title matches rank above description ones
listingSchema.index({ title: "text", description: "text", isbn: "text" }, { weights: { title: 5, isbn: 5, description: 1 } });

listingSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    ret.images = (ret.images ?? []).filter((image: { removed?: boolean }) => !image.removed);
    return ret;
};

export const Listing = model("Listing", listingSchema);
