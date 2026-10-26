import { model, Schema } from "mongoose";

// Lakehead's breadth elective types, A Humanities, B Social Science, C Interdisciplinary, D Natural Science, E Professional
export const ELECTIVE_TYPES = ["A", "B", "C", "D", "E"] as const;
export type ElectiveType = typeof ELECTIVE_TYPES[number];

// _id is a slug of school + code ("lakehead-university:comp-3415") so the same code at two schools never collides
const courseSchema = new Schema(
    {
        _id: { type: String, required: true, lowercase: true, trim: true, match: [/^[a-z0-9-]+:[a-z0-9-]+$/, "Invalid course id"] },
        school: { type: String, ref: "School", required: true },

        // identity
        subject: { type: String, required: true, uppercase: true, trim: true, maxlength: 10 }, // "COMP"
        number: { type: String, required: true, uppercase: true, trim: true, maxlength: 10 }, // "3415", sometimes with a letter
        title: { type: String, required: true, trim: true, maxlength: 200 }, // "Software Engineering"

        // filtering (US-07): course type, and the programs it belongs to
        electiveTypes: { type: [String], enum: ELECTIVE_TYPES, default: [] }, // a course can count as more than one
        programs: [{ type: String, ref: "Program" }],

        active: { type: Boolean, default: true },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

courseSchema.index({ school: 1, subject: 1, number: 1 }, { unique: true });
courseSchema.index({ subject: "text", number: "text", title: "text" });

courseSchema.virtual("code").get(function () {
    return `${this.subject} ${this.number}`; // "COMP 3415"
});

courseSchema.methods.toJSON = function () {
    const ret = this.toObject({ virtuals: true }) as any;
    delete ret.__v;
    delete ret.id; // virtuals adds a copy of _id
    return ret;
};

export const Course = model("Course", courseSchema);
