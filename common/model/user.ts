import { Schema, Types, model, HydratedDocument } from "mongoose";
import { sendEmail } from "@common/email.ts";

// TODO use this across whole app this is like a "Public identity" that should be viewable by anyone for populate
export const PUBLIC_USER_FIELDS = "firstName lastName avatarUrl rating bio school";

export const USER_ROLES = ["student", "moderator", "admin"] as const;
export type UserRole = typeof USER_ROLES[number];

export interface IUser {
    _id?: string;
    email: string;
    emailVerified: boolean;
    emailToken?: string;
    passwordHash?: string; // missing for google-only accounts
    googleId?: string;
    firstName: string;
    lastName: string;
    lastLoginAt?: Date;
    roles: UserRole[];
    suspended: boolean;
    suspendedUntil?: Date;
    suspensionReason?: string;
    school?: string;
    program?: string;
    courses: string[];
    startStudyYear?: number;
    endStudyYear?: number;
    avatarUrl?: string;
    bio?: string;
    resetToken?: { issuedAt: Date; token: string; } | null;
    createdAt?: Date;
    updatedAt?: Date;
    rating: {
        average: number;
        count: number;
    };

    toJSON(): Omit<IUser, "passwordHash">;
    isAlumni(): boolean;
}

const userSchema = new Schema<IUser>(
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
        emailToken: { type: String },
        emailVerified: { type: Boolean, default: false },
        googleId: { type: String, unique: true, sparse: true }, // google "sub", sparse so password users can skip it
        passwordHash: { type: String, required: function (this: IUser) { return !this.googleId; }, select: false }, // REMINDER!!!!! NEVER RETURN THIS DOCUMENT RAW (sure its a hash but not a good look)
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
        startStudyYear: { type: Number, min: 2000, max: 2400 },
        endStudyYear: { type: Number, min: 2000, max: 2400 },

        // profile display
        avatarUrl: { type: String, trim: true },
        bio: { type: String, trim: true, maxlength: 500 },
        rating: {
            average: { type: Number, default: 0, min: 0, max: 5 },
            count: { type: Number, default: 0, min: 0 },
        },

        // password reset
        resetToken: {
            type: {
                issuedAt: { type: Date, required: true },
                token: { type: String, required: true },
            },
            default: null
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
    return ret;
};

userSchema.methods.isAlumni = function () {
    return this.endStudyYear && this.endStudyYear < new Date().getFullYear();
}

export const User = model<IUser>("User", userSchema)

export function notifyUser(email: string, subject: string, message: string) {
    sendEmail({
        to: email,
        subject,
        html: "You have a new notification from the STEM Center:<br><br>" + message
    });
}