import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";

export class AccountRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account");
        this.router.get("/:id", this.getById);
    }

    private getById = async (ctx: RouterContext<"/:id">) => {
        const userId = ctx.params.id;
        if (!isValidObjectId(userId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid user ID");
        
        const user = await User.findById(userId);
        if (!user) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = user.toJSON();
    };
}