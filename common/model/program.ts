import { model, Schema } from "mongoose";

export const PROGRAM_TYPES = ["undergraduate", "graduate", "post graduate"] as const;
export type ProgramType = typeof PROGRAM_TYPES[number];

export const PROGRAM_CREDENTIALS = ["BEng", "HBSc", "BSc", "MSc", "MEng", "PhD"] as const;
export type ProgramCredential = typeof PROGRAM_CREDENTIALS[number];

// _id is a readable slug ("computer-science-hbsc"), the same ids the frontend's program bank uses
const programSchema = new Schema(
    {
        _id: { type: String, required: true, lowercase: true, trim: true, match: [/^[a-z0-9-]+$/, "Invalid slug"] },
        school: { type: String, ref: "School", required: true, index: true },

        // display
        name: { type: String, required: true, trim: true, maxlength: 100 }, // "Computer Science"
        type: { type: String, enum: PROGRAM_TYPES, required: true },

        credential: { type: String, enum: PROGRAM_CREDENTIALS, required: true },
        stream: { type: String, trim: true, maxlength: 50 }, // e.g. "Thesis", "Project"
        coop: { type: Boolean, default: false },
        aliases: [{ type: String, trim: true, maxlength: 20 }], // short forms students type, e.g. "CS", "SE"

        active: { type: Boolean, default: true },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

programSchema.methods.toJSON = function () {
    const ret = this.toObject() as any;
    delete ret.__v;
    return ret;
};

export const Program = model("Program", programSchema);
