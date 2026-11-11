import { Schema, model } from "mongoose";

export interface IRating {
    rating: number;
    comment?: string;
    Reviewer: Schema.Types.ObjectId;
    Reviewee: Schema.Types.ObjectId;
}

const ratingSchema = new Schema<IRating>(
    {
        rating: { type: Number, required: true, min: 1, max: 5 },
        comment: { type: String, trim: true, maxlength: 500 },
        Reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
        Reviewee: { type: Schema.Types.ObjectId, ref: "User", required: true },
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