import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User, IUser, USER_ROLES } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { authMiddleware, roleMiddleware } from "@common/auth.ts";

export class AccountRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account");
        this.router.get("/", authMiddleware, this.getMe);
        // /all has to come before /:id or it gets read as an id
        this.router.get("/all", authMiddleware, roleMiddleware(["admin"]), this.getAll);
        this.router.get("/:id", authMiddleware, this.getById);
        this.router.patch("/:id/role", authMiddleware, roleMiddleware(["admin"]), this.setRole);
        this.router.delete("/:id", authMiddleware, this.deleteById);
    }

    private getMe = (ctx: RouterContext<"/">) => {
        const userId = ctx.state.user?.id;
        if (!userId) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

        const user: IUser = ctx.state.user;

        ctx.response.status = 200;
        ctx.response.body = user.toJSON();
    }

    private getAll = async (ctx: RouterContext<"/all">) => {
        const users = await User.find().sort({ createdAt: -1 });

        ctx.response.status = 200;
        ctx.response.body = users.map((user) => user.toJSON());
    };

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

    private setRole = async (ctx: RouterContext<"/:id/role">) => {
        const userId = ctx.params.id;
        const role = await this.getBodyValue(ctx, "role");
        if (!isValidObjectId(userId) || !USER_ROLES.includes(role)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "A valid user ID and a role of student, moderator or admin are required");
        }

        const user = await User.findById(userId);
        if (!user) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        // an admin can't demote themselves, so the last admin can't lock everyone out
        const requestingUser: IUser = ctx.state.user;
        if (requestingUser._id!.toString() === userId) {
            return ServiceError.COMMON.FORBIDDEN.send(ctx, "You can't change your own role");
        }

        user.roles = [role];
        await user.save();

        ctx.response.status = 200;
        ctx.response.body = user.toJSON();
    }
}
