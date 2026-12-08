import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { GroupChat } from "@common/model/groupchat.ts";
import { Message } from "@common/model/message.ts";
import { Listing } from "@common/model/listing.ts";
import { IUser, notifyUser } from "@common/model/user.ts";
import { authMiddleware, authWebsocketMiddleware } from "@common/auth.ts";
import { isValidObjectId } from "mongoose";
import { RouterContext, Context } from "@oak/oak";

const PER_LIST_PAGE = 10;
const MAX_MESSAGE_SIZE = 500; // idk if this is a good limit but i guess we'll see

interface ILiveEvent {
    authorId: string,
    type: 'start_typing' | 'end_typing' | 'new_message',
    data?: unknown;
}
class LiveChat {
    readonly chatId: string;
    sockets = new Map<WebSocket, string>();

    constructor(chatId: string) {
        this.chatId = chatId;
    }

    add(user: IUser, socket: WebSocket) {
        const userId = user._id!.toString();
        this.sockets.set(socket, userId);

        socket.onmessage = (e) => {
            let msg: any
            try {
                msg = JSON.parse(e.data);
            } catch {
                return;
            }

            if (msg?.type === "start_typing" || msg?.type === "end_typing") {
                this.broadcast({ authorId: userId, type: msg.type });
            }
        };

        const leave = () => {
            if (!this.sockets.delete(socket)) return;

            this.broadcast({ authorId: userId, type: "end_typing" });

            if (this.sockets.size === 0) {
                // chat has no listeners so we deleting the live chat
                liveChats.delete(this.chatId);
            }
        };

        socket.onclose = leave;
        socket.onerror = leave;
    }

    broadcast(event: ILiveEvent) {
        const data = JSON.stringify(event);
        for (const [socket, userId] of this.sockets) {
            // never send to closed connections
            if (socket.readyState === WebSocket.OPEN) socket.send(data);
        }
    }

    broadcastNewMessage(user: IUser, message: unknown) {
        this.broadcast({
            authorId: user._id!.toString(),
            type: "new_message",
            data: message,
        });
    }
}

const liveChats = new Map<string, LiveChat>();

export class GroupChatRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/groupchat");

        this.router.get("/list", authMiddleware, this.userList);
        this.router.get("/unread", authMiddleware, this.unread);
        this.router.post("/create", authMiddleware, this.createByListing);

        this.router.get("/listing/:id", authMiddleware, this.getByListing);

        this.router.get("/:id", authMiddleware, this.getById);
        this.router.get("/:id/messages", authMiddleware, this.getMessages);
        this.router.post("/:id/send", authMiddleware, this.sendMessage);
        this.router.post("/:id/read", authMiddleware, this.markRead);
        this.router.get("/:id/ws", authWebsocketMiddleware, this.connect);
    };

    private async getChat(ctx: Context, id: string) {
        if (!isValidObjectId(id)) return null;
        const user: IUser = ctx.state.user;
        return await GroupChat.findOne({ _id: id, members: user._id! }); // users can only get their own chats
    };

    private getById = async (ctx: RouterContext<"/:id">) => {
        const groupChatId = ctx.params.id;
        if (!isValidObjectId(groupChatId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid ID");
        
        const groupChat = await this.getChat(ctx, groupChatId);
        if (!groupChat) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = await groupChat.toPreviewJSON();
    };

    private getMessages = async (ctx: RouterContext<"/:id/messages">) => {
        const groupChatId = ctx.params.id;
        if (!isValidObjectId(groupChatId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid ID");
        
        const groupChat = await this.getChat(ctx, groupChatId);
        if (!groupChat) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = await groupChat.getMessages();
    };

    private sendMessage = async (ctx: RouterContext<"/:id/send">) => {
        const groupChatId = ctx.params.id;
        if (!isValidObjectId(groupChatId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid ID");

        const user: IUser = ctx.state.user;

        const chat = await this.getChat(ctx, groupChatId);
        if (!chat) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        const raw = await this.getBodyValue(ctx, "content");
        if (typeof raw !== "string") return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid content");

        const content = raw.trim(); // bye bye spaces
        if (content.length <= 0 || content.length > MAX_MESSAGE_SIZE) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, `Message must be between 1 and ${MAX_MESSAGE_SIZE} characters long`);

        const message = await Message.create({
            type: "text",
            chatId: chat._id,
            author: user._id!,
            content,
        });

        await GroupChat.updateOne({ _id: chat._id }, { $set: { updatedAt: message.createdAt } }); // update chat list for everyone
        const populatedMessage = await message.populateMessage();
        
        const liveChat = liveChats.get(chat._id.toString());
        if (liveChat) {
            // this is one reason to hate typescript
            liveChat.broadcastNewMessage(user, (populatedMessage as any).toObject());
        }

        ctx.response.status = 201;
        ctx.response.body = populatedMessage;
    };

    private getByListing = async (ctx: RouterContext<"/listing/:id">) => {
        const listingId = ctx.params.id;
        if (!isValidObjectId(listingId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid ID");

        const user: IUser = ctx.state.user;

        const groupChat = await GroupChat.findOne({ creator: user._id!, listing: listingId });
        if (!groupChat) return ServiceError.COMMON.NOT_FOUND.send(ctx);
        
        ctx.response.status = 200;
        ctx.response.body = await groupChat.toPreviewJSON();
    };

    // substrings are here to prevent hitting max length limits
    private createByListing = async (ctx: RouterContext<"/create">) => {
        const listingId: string = await this.getBodyValue(ctx, "listing"); // listing id
        if (!isValidObjectId(listingId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid ID");

        const listing = await Listing.findById(listingId).populate<{ Owner: IUser }>("Owner");
        if (!listing) return ServiceError.CHAT.LISTING_NOT_FOUND.send(ctx);

        const user: IUser = ctx.state.user;
        if (listing.Owner._id!.toString() === user._id!.toString()) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Cannot create a chat for your own listing");
        }
        
        let groupChat;
        try {   
            groupChat = await GroupChat.create({
                title: listing.title.substring(0, 40) + " - " + user.firstName.substring(0, 40),
                creator: user._id!,
                members: [user._id!, listing.Owner._id!],
                listing: listing._id,
            });
        } catch(err: any) {
            // Mongoose duplicate error
            if (err?.code === 11000) return ServiceError.CHAT.CHAT_ALREADY_EXISTS.send(ctx);

            return ServiceError.COMMON.SERVER_ERROR.send(ctx);
        }

        const shortedTitle = listing.title.substring(0, 100);
        try {
            await Message.create({
                type: "system",
                chatId: groupChat._id,
                content: `${user.firstName} started a chat about "${shortedTitle}"`,
            });
        } catch (err) {
            // i dont know why this would fail right after but better safe then sorry
            await GroupChat.deleteOne({ _id: groupChat._id });
            return ServiceError.COMMON.SERVER_ERROR.send(ctx);
        }
        
        notifyUser(listing.Owner.email, "New group chat started", `${user.firstName} ${user.lastName} has started a chat about your listing "${shortedTitle}"`);

        ctx.response.status = 201;
        ctx.response.body = await groupChat.toPreviewJSON();
    };

    private userList = async (ctx: RouterContext<"/list">) => {
        const user: IUser = ctx.state.user;
        const page = Math.max(Number(ctx.request.url.searchParams.get("page")) || 1, 1);
        const filter = { members: user._id! };

        const chats = await GroupChat.find(filter)
            .sort({ updatedAt: -1, _id: -1 })
            .skip((page - 1) * PER_LIST_PAGE)
            .limit(PER_LIST_PAGE);

        const total = await GroupChat.countDocuments(filter);

        ctx.response.status = 200;
        ctx.response.body = { // for frontend pagination
            chats: await Promise.all(chats.map((c) => c.toPreviewJSON(user._id!))),
            page,
            total,
            totalPages: Math.ceil(total / PER_LIST_PAGE),
            hasMore: page * PER_LIST_PAGE < total,
        };
    };

    // the navbar polls this to show a badge, so it only returns chats that have something new
    private unread = async (ctx: RouterContext<"/unread">) => {
        const user: IUser = ctx.state.user;
        const chats = await GroupChat.find({ members: user._id! });

        const counts = await Promise.all(chats.map(async (c) => ({
            _id: c._id,
            title: c.title,
            unreadCount: await c.getUnreadCount(user._id!),
        })));
        const unreadChats = counts.filter((c) => c.unreadCount > 0);

        ctx.response.status = 200;
        ctx.response.body = {
            total: unreadChats.reduce((sum, c) => sum + c.unreadCount, 0),
            chats: unreadChats,
        };
    };

    private markRead = async (ctx: RouterContext<"/:id/read">) => {
        const groupChatId = ctx.params.id;
        if (!isValidObjectId(groupChatId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid ID");

        const user: IUser = ctx.state.user;
        const chat = await this.getChat(ctx, groupChatId);
        if (!chat) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        // timestamps off so reading a chat doesn't bump it to the top of everyone's list
        await GroupChat.updateOne(
            { _id: chat._id },
            { $set: { [`lastRead.${user._id}`]: new Date() } },
            { timestamps: false },
        );

        ctx.response.status = 200;
        ctx.response.body = { ok: true };
    };

    // only for listening for new messages, maybe also when someones typing
    private connect = async (ctx: RouterContext<"/:id/ws">) => {
        if (!ctx.isUpgradable) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Upgrade Required");

        const chat = await this.getChat(ctx, ctx.params.id);
        if (!chat) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        const chatId = chat._id.toString();
        const socket = ctx.upgrade();

        // chat only exists if theres already another person watching it
        let liveChat = liveChats.get(chatId);
        if (!liveChat) {
            liveChat = new LiveChat(chatId);
            liveChats.set(chatId, liveChat);
        }

        liveChat.add(ctx.state.user, socket);
    };
}