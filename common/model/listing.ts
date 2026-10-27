import { Schema, model } from "mongoose";

export interface IListing {
    dateCreated: Date;
    descriptionText: string;
    price: number;
    quantity?: number;
    Owner: Schema.Types.ObjectId;
}

const listingSchema = new Schema<IListing>(
    {
        dateCreated: { type: Date, default: Date.now },
        descriptionText: { type: String, required: true, trim: true, maxlength: 500 },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, min: 0 },
        Owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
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