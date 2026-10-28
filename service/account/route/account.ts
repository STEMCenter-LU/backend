import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User, IUser } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { authMiddleware, roleMiddleware } from "@common/auth.ts";

export class AccountRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account");
        this.router.get("/", authMiddleware, this.getMe);
        this.router.get("/:id", authMiddleware, this.getById);
        this.router.delete("/:id", authMiddleware, this.deleteById);
    }

    private getMe = (ctx: RouterContext<"/">) => {
        const userId = ctx.state.user?.id;
        if (!userId) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

        const user: IUser = ctx.state.user;

        ctx.response.status = 200;
        ctx.response.body = user.toJSON();
    }

    private getById = async (ctx: RouterContext<"/:id">) => {
        const userId = ctx.params.id;
        if (!isValidObjectId(userId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid user ID");
        
        const user = await User.findById(userId);
        if (!user) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = user.toJSON();
    };

    private deleteById = async (ctx: RouterContext<"/:id">) => {
        const userId = ctx.params.id;
        if (!isValidObjectId(userId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid user ID");

        const user = await User.findById(userId);
        if (!user) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        const requestingUser: IUser = ctx.state.user;
        if (requestingUser._id!.toString() !== userId && !requestingUser.roles.includes("admin")) {
            return ServiceError.COMMON.FORBIDDEN.send(ctx, "You do not have permission to delete this user");
        }

        await User.findByIdAndDelete(userId);

        ctx.response.status = 200;
        ctx.response.body = { message: "User deleted successfully" };
    }
}