import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { IUser, User } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import bcrypt from "bcrypt";
import { createAuthToken } from "@common/auth.ts";
import { School } from "@common/model/school.ts";
import { isValidObjectId } from "mongoose";
import { Resend } from "npm:resend";
import crypto from "node:crypto";
import { HydratedDocument } from "mongoose";
import { authMiddleware } from "@common/auth.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);

export class AuthRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account/auth");
        this.router.post("/login", this.login);
        this.router.post("/register", this.register);
        this.router.get("/verify-email", authMiddleware, this.verifyEmail);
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

    private register = async (ctx: RouterContext<"/register">) => {
        const email: string = await this.getBodyValue(ctx, "email");
        const password: string = await this.getBodyValue(ctx, "password");
        const firstName: string = await this.getBodyValue(ctx, "firstName");
        const lastName: string = await this.getBodyValue(ctx, "lastName");
        const schoolId: string = await this.getBodyValue(ctx, "school");
        const startStudyYear: number = await this.getBodyValue(ctx, "startStudyYear");
        const endStudyYear: number = await this.getBodyValue(ctx, "endStudyYear");

        if (!email || !password || !firstName || !lastName || !schoolId || !startStudyYear || !endStudyYear) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing required fields");
        if (!isValidObjectId(schoolId)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid school ID");

        const existingUser = await User.findOne({ email });
        if (existingUser) return ServiceError.ACCOUNT.EMAIL_ALREADY_REGISTERED.send(ctx);

        const school = await School.findById(schoolId);
        if (!school) return ServiceError.COMMON.NOT_FOUND.send(ctx, "School not found");

        const emailDomain = email.split("@")[1].toLowerCase();
        if (!school.emailDomains.includes(emailDomain)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Email domain does not match " + school.name);

        const passwordHash = await bcrypt.hash(password, 10);

        try {
            const newUser = await User.create({
                email,
                passwordHash,
                firstName,
                lastName,
                roles: ["student"],
                emailVerified: false,
                school: school._id.toString(),
                startStudyYear,
                endStudyYear,
                emailToken: crypto.randomBytes(32).toString("hex"),
            });

            resend.emails.send({
                from: 'onboarding@resend.dev',
                to: email,
                subject: 'Welcome to STEM! Please verify your email!',
                html: 'Your verification token is: <strong>' + newUser.emailToken + '</strong>'
            });

            ctx.response.status = 201;
            ctx.response.body = {
                message: "User registered successfully!",
                id: newUser._id,
                token: createAuthToken(newUser._id.toString(), newUser.email, newUser.roles, ctx.request.ip),
            };
        } catch (error) {
            console.error("Error creating user:", error);
            return ServiceError.COMMON.SERVER_ERROR.send(ctx, "Failed to create user");
        }
    }

    private verifyEmail = async (ctx: RouterContext<"/verify-email">) => {
        const token: string = ctx.request.url.searchParams.get("token") || "";
        if (!token) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing token");

        const user: HydratedDocument<IUser> = ctx.state.user!;
        if (user.emailVerified) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Email already verified");
        if (user.emailToken === undefined) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "No token set for this user");
        if (user.emailToken !== token) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid token");

        user.emailVerified = true;
        user.emailToken = undefined;
        await user.save();
    }
}