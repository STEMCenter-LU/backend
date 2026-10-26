import { model, Schema } from "mongoose";

export const USER_ROLES = ["student", "moderator", "admin"] as const;
export type UserRole = typeof USER_ROLES[number];

// weekly availability: always seven days, Monday first, each with its free times as minutes from midnight
// (0 = 00:00, 1440 = the next midnight), sorted and not overlapping
export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Weekday = typeof WEEKDAYS[number];
export const AVAILABILITY_STEP = 15; // minutes, times land on :00, :15, :30, :45
export const AVAILABILITY_MAX_SLOTS = 12; // per day

const emptyWeek = () => WEEKDAYS.map((day) => ({ day, slots: [] }));

const slotSchema = new Schema(
    {
        start: { type: Number, required: true, min: 0, max: 1440 },
        end: { type: Number, required: true, min: 0, max: 1440 },
    },
    { _id: false },
);

const daySchema = new Schema(
    {
        day: { type: String, enum: WEEKDAYS, required: true },
        slots: { type: [slotSchema], default: [] },
    },
    { _id: false },
);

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
        // slugs, e.g. "lakehead-university", "computer-science-hbsc" (see MODELS.md)
        school: { type: String, ref: "School", required: true, trim: true },
        program: { type: String, ref: "Program", trim: true },
        courses: [{ type: String, ref: "Course" }],
        startStudyYear: { type: Number, min: 2000, max: 2400 },
        endStudyYear: { type: Number, min: 2000, max: 2400 },

        // where they study or meet up, free text (e.g. "Thunder Bay campus")
        location: { type: String, trim: true, maxlength: 100 },
        availability: {
            type: [daySchema],
            default: emptyWeek,
            validate: {
                validator: (week: { day: string }[]) => week.length === 7 && WEEKDAYS.every((day, i) => week[i]?.day === day),
                message: "Availability needs the seven days, Monday to Sunday",
            },
        },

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
    // accounts from before availability existed still answer with the seven empty days
    if (!ret.availability?.length) ret.availability = emptyWeek();
    return ret;
};

export const User = model("User", userSchema);
