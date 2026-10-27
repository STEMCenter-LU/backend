import { model, Schema } from "mongoose";

const programSchema = new Schema(
    {
        name: {  type: String,  required: true,  trim: true },
        school: { type: Schema.Types.ObjectId, ref: "School", required: true, index: true },
    },
    { timestamps: true },
);


programSchema.index({ school: 1, name: 1 }, { unique: true }); //programs unique PER the school (2 schools can havbe Comp Sci)

export const Program = model("Program", programSchema);