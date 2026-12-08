import { Schema, model, Types } from "mongoose";
import { IUser } from "@common/model/user.ts";

export interface IReport {
    type: "listing" | "message";
    targetModel: "Listing" | "Message";
    target: Types.ObjectId;
    targetId: Types.ObjectId;
    reason: string;
    details?: string;
    Reporter: Types.ObjectId | IUser;
    status: "open" | "dismissed" | "removed";
    ResolvedBy?: Types.ObjectId;
}

const reportSchema = new Schema<IReport>(
    {
        type: { type: String, enum: ["listing", "message"], required: true },
        targetModel: { type: String, enum: ["Listing", "Message"], required: true },
        // target is populated for display, targetId stays even after the content is deleted
        target: { type: Types.ObjectId, refPath: "targetModel", required: true },
        targetId: { type: Types.ObjectId, required: true },
        reason: { type: String, required: true, trim: true, maxlength: 100 },
        details: { type: String, trim: true, maxlength: 500 },
        Reporter: { type: Types.ObjectId, ref: "User", required: true },
        status: { type: String, enum: ["open", "dismissed", "removed"], default: "open" },
        ResolvedBy: { type: Types.ObjectId, ref: "User" },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

reportSchema.methods.toJSON = function () {
    const ret = this.toObject() as any; 
    return ret;
};

export const Report = model<IReport>("Report", reportSchema)
