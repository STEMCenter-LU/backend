import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { GroupChat } from "@common/model/groupchat.ts";
import { authMiddleware } from "@common/auth.ts";
import { isValidObjectId } from "mongoose";
import { RouterContext } from "@oak/oak";

export class GroupChatRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/groupchat");
        this.router.get("/:id", authMiddleware, this.getById);
    }

    // TODO: createByListing, getMessages, deleteChat, addMember, deleteMember, setTitle
    private getById = async (ctx: RouterContext<"/:id">) => {
        const groupChatId = ctx.params.id;
        if (!isValidObjectId(groupChatId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid user ID");
        
        const groupChat = await GroupChat.findById(groupChatId);
        if (!groupChat) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = groupChat.toPreviewJSON();
    };
}