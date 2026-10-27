import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import bcrypt from "bcrypt";
import { createAuthToken } from "@common/auth.ts";

export class AuthRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account/auth");
        this.router.post("/login", this.login);
    }

    private login = async (ctx: RouterContext<"/login">) => {
        const email: string = await this.getBodyValue(ctx, "email");
        const password: string = await this.getBodyValue(ctx, "password");
        if (!email || !password) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing email or password");
        
        const user = await User.findOne({ email }).select("+passwordHash");
        if (!user) return ServiceError.ACCOUNT.INVALID_CREDENTIALS.send(ctx);
        
        const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordValid) return ServiceError.ACCOUNT.INVALID_CREDENTIALS.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = {
            message: "Login successful!",
            id: user._id,
            token: createAuthToken(user._id.toString(), user.email, user.roles, ctx.request.ip),
        };
    }
}