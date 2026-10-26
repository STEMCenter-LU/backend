import { model, Schema } from "mongoose";

// _id is a readable slug ("lakehead-university") so the frontend's banks and user/listing refs stay stable
const schoolSchema = new Schema(
    {
        _id: { type: String, required: true, lowercase: true, trim: true, match: [/^[a-z0-9-]+$/, "Invalid slug"] },
        name: { type: String, required: true, trim: true, maxlength: 100 },
        shortName: { type: String, trim: true, maxlength: 30 }, // e.g. "Lakehead"

        // only addresses on these domains can register (FR-01), new campuses/universities are a new document (NFR-05)
        emailDomains: {
            type: [{ type: String, lowercase: true, trim: true }],
            required: true,
            validate: {
                validator: (v: string[]) => v.length > 0,
                message: "A school must have at least one email domain",
            },
        },

        active: { type: Boolean, default: true },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

schoolSchema.index({ emailDomains: 1 }, { unique: true });

schoolSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    return ret;
};

export const School = model("School", schoolSchema);
