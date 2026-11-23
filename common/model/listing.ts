import { Schema, model } from "mongoose";
import { IUser } from "./user.ts";

export interface IListing {
    title: string;
    descriptionText: string;
    imageUrl?: string;
    price: number;
    quantity?: number;
    Owner: Schema.Types.ObjectId | IUser;
    tags?: string[];
}

const listingSchema = new Schema<IListing>(
    {
        title: { type: String, required: true, trim: true, maxlength: 100 },
        descriptionText: { type: String, required: true, trim: true, maxlength: 500 },
        imageUrl: { type: String, trim: true },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, min: 0 },
        Owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
        tags: { type: [String], default: [] }
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

listingSchema.methods.toJSON = function () {
    const ret = this.toObject() as any; 
    return ret;
};

export const Listing = model<IListing>("Listing", listingSchema)