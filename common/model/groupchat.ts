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
    lastRead: Map<string, Date>; // user id => when they last opened the chat
    createdAt: Date;
    updatedAt: Date;

    toPreviewJSON(userId?: string | Types.ObjectId): Promise<IGroupChatPreview>
    toChatJSON(): Promise<IGroupChatFull>;
    getLastMessage(): Promise<IMessage | null>;
    getMessages(): Promise<IMessage[]>;
    getUnreadCount(userId: string | Types.ObjectId): Promise<number>;
}

const groupChatSchema = new Schema<IGroupChat>(
    {
        title: { type: String, required: true, trim: true, maxlength: 100 },
        creator: { type: Schema.Types.ObjectId, ref: "User", required: true },  
        members: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], required: true },
        listing: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
        lastRead: { type: Map, of: Date, default: {} }
    },
    {
        timestamps: true, // createdAt, updatedAt
    },
);

// pass a user id to also get how many messages they haven't read
groupChatSchema.methods.toPreviewJSON = async function(userId?: string | Types.ObjectId) {
    const ret = this.toObject() as any;
    delete ret.lastRead; // other members don't need to know when you last looked
    ret.lastMessage = await this.getLastMessage();
    if (userId) ret.unreadCount = await this.getUnreadCount(userId);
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

// messages from other people since the user last opened the chat (system messages don't count)
groupChatSchema.methods.getUnreadCount = async function(userId: string | Types.ObjectId) {
    const lastRead = this.lastRead?.get(userId.toString()) ?? new Date(0);
    return await Message.countDocuments({
        chatId: this._id,
        createdAt: { $gt: lastRead },
        author: { $ne: userId },
        type: { $ne: "system" },
    });
};

groupChatSchema.index({ members: 1, updatedAt: -1, _id: -1 });
groupChatSchema.index({ creator: 1, listing: 1 }, { unique: true });

export const GroupChat = model<IGroupChat>("GroupChat", groupChatSchema)