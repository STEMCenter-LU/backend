import { Schema, model } from "mongoose";

export interface IRating {
    rating: number;
    comment?: string;
    Owner: Schema.Types.ObjectId;
    Listing: Schema.Types.ObjectId;
}

const ratingSchema = new Schema<IRating>(
    {
        rating: { type: Number, required: true, min: 1, max: 5 },
        comment: { type: String, trim: true, maxlength: 500 },
        Owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
        Listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true }
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

ratingSchema.methods.toJSON = function () {
    const ret = this.toObject() as any; 
    return ret;
};

export const Rating = model<IRating>("Rating", ratingSchema)