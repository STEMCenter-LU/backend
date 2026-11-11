import { Schema, model } from "mongoose";
import { IUser, PUBLIC_USER_FIELDS } from "@common/model/user.ts";

export interface IMessage {
    type: 'text' | 'media' | 'system';
    chatId: Schema.Types.ObjectId;
    author?: Schema.Types.ObjectId;
    content: string;
    createdAt: Date;
    updatedAt: Date;
}

/**
 * Message Types (Murad explained):
 * 1. Text Message: normal message, everything is normal. content can contain links but be careful for xss
 * 2. Media Message: The content is ONLY a link to the media, nothing else. If they upload media with a caption, it will make TWO MESSAGES (one text, one media)
 * 3. System Message: This is a message that is sent by the system, not a user. "Murad Akhmedov added Kai Thompson to the chat"
 */


const messageSchema = new Schema<IMessage>(
    {
        type: { type: String, enum: ['text', 'media', 'system'], required: true },
        chatId: { type: Schema.Types.ObjectId, ref: "GroupChat", required: true },
        author: { type: Schema.Types.ObjectId, ref: "User", required: false },
        content: { type: String, required: true, trim: true, maxlength: 500 },
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

messageSchema.methods.toJSON = function () {
    const ret = this.toObject() as any; 
    return ret;
};

messageSchema.methods.populateMessage = async function () {
    if (this.author && !this.populated("author")) {
        await this.populate("author", PUBLIC_USER_FIELDS);
    }
    return this;
};

// TODO indexes

export const Message = model<IMessage>("Message", messageSchema)