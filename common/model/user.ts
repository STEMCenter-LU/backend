import { Schema, model, InferSchemaType } from "mongoose";

export const USER_ROLES = ["student", "moderator", "admin"] as const;
export type UserRole = typeof USER_ROLES[number];

const userSchema = new Schema(
    {
        // identity
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"],
        },
        emailVerified: { type: Boolean, default: false },
        passwordHash: { type: String, required: true, select: false }, // REMINDER!!!!! NEVER RETURN THIS DOCUMENT RAW (sure its a hash but not a good look)
        firstName: { type: String, required: true, trim: true, maxlength: 50 },
        lastName: { type: String, required: true, trim: true, maxlength: 50 },
        lastLoginAt: { type: Date },

        // control
        roles: {
            type: [String],
            enum: USER_ROLES,
            default: ["student"],
            validate: {
                validator: (v: string[]) => v.length > 0,
                message: "A user must have at least one role",
            },
        },

        // bans
        suspended: { type: Boolean, default: false },
        suspendedUntil: { type: Date },
        suspensionReason: { type: String, trim: true, maxlength: 500 },
        
        // academics
        school: { type: Schema.Types.ObjectId, ref: "School" }, // Not required, since admins might not have a school
        program: { type: Schema.Types.ObjectId, ref: "Program" },
        courses: [{ type: Schema.Types.ObjectId, ref: "Course" }],
        startStudyYear: { type: Number, min: 2000, max: 2400 },
        endStudyYear: { type: Number, min: 2000, max: 2400 },

        // profile display
        avatarUrl: { type: String, trim: true },
        bio: { type: String, trim: true, maxlength: 500 },
        rating: {
            average: { type: Number, default: 0, min: 0, max: 5 },
            count: { type: Number, default: 0, min: 0 },
        },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

userSchema.methods.toJSON = function () {
    const ret = this.toObject() as any; 
    delete ret.passwordHash;
    delete ret.__v;
    ret.isAlumni = ret.endStudyYear && ret.endStudyYear < new Date().getFullYear();
    return ret;
};

export const User = model("User", userSchema);

export interface UserType extends InferSchemaType<typeof userSchema> {
    isAlumni?: boolean; // computed property, not stored in DB
}