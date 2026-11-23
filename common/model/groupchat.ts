import { Schema, Types, model } from "mongoose";
import { Message, IMessage } from "@common/model/message.ts"
import { IUser, PUBLIC_USER_FIELDS } from "@common/model/user.ts";

export interface IGroupChatPreview extends IGroupChat {
    lastMessage: IMessage | null;
}

export interface IGroupChatFull extends IGroupChat {
    messages: IMessage[];
}

export interface IGroupChat {
    title: string;
    creator: Types.ObjectId;
    members: Types.ObjectId[];
    listing: Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;

    toPreviewJSON(): Promise<IGroupChatPreview>
    toChatJSON(): Promise<IGroupChatFull>;
    getLastMessage(): Promise<IMessage | null>;
    getMessages(): Promise<IMessage[]>;
}

const groupChatSchema = new Schema<IGroupChat>(
    {
        title: { type: String, required: true, trim: true, maxlength: 100 },
        creator: { type: Schema.Types.ObjectId, ref: "User", required: true },  
        members: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], required: true },
        listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true }
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

groupChatSchema.methods.toPreviewJSON = async function() {
    const ret = this.toObject() as any;
    ret.lastMessage = await this.getLastMessage();
    return ret;
};

groupChatSchema.methods.toChatJSON = async function() {
    const ret = this.toObject() as any;
    ret.messages = await this.getMessages();
    return ret;
};

groupChatSchema.methods.getLastMessage = async function() {
    return await Message.findOne({ chatId: this._id }) // findOne, to find the last message
        .sort({ createdAt: -1 })
        .populate("author", PUBLIC_USER_FIELDS)
        .lean();
};

groupChatSchema.methods.getMessages = async function() {
    return await Message.find({ chatId: this._id })
        .sort({ createdAt: 1 })
        .populate("author", PUBLIC_USER_FIELDS)
        .lean();
};

groupChatSchema.index({ members: 1, updatedAt: -1, _id: -1 });
groupChatSchema.index({ creator: 1, listing: 1 }, { unique: true });

export const GroupChat = model<IGroupChat>("GroupChat", groupChatSchema)