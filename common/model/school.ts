import { model, Schema } from "mongoose";

const schoolSchema = new Schema(
    {
        name: { type: String, required: true, unique: true, trim: true, maxlength: 150 },
        shortName: { type: String, trim: true, maxlength: 20 },
        emailDomains: [{ type: String, trim: true, maxlength: 100 }], // format: ["lakeheadu.ca"]
        city: { type: String, trim: true, maxlength: 100 },
        province: { type: String, trim: true, maxlength: 100 },
        country: { type: String, trim: true, maxlength: 100, default: "Canada" },
        website: { type: String, trim: true },
    },
    { timestamps: true },
);

export const School = model("School", schoolSchema);