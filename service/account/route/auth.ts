import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { IUser, User } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import bcrypt from "bcryptjs";
import { createAuthToken } from "@common/auth.ts";
import { School } from "@common/model/school.ts";
import { isValidObjectId } from "mongoose";
import { Resend } from "resend";
import { nanoid } from "nanoid";
import { HydratedDocument } from "mongoose";
import { authMiddleware } from "@common/auth.ts";
import { google } from "@common/google.ts";

const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);
const RESET_COOLDOWN = 5 * 60 * 1000; // 15 minutes

function sendEmailVerification(user: HydratedDocument<IUser>) {
    if (user.emailVerified) return;
    if (!user.emailToken) return;
    if (user.email === "testuser@example.com") return; // Skip sending email for test user

    resend.emails.send({
        from: 'support@resend.vops.cc',
        to: user.email,
        subject: 'Welcome to the STEM Center!',
        html: 'Your verification token is: <strong>' + user.emailToken + '</strong>'
    });
}

function issuePasswordReset(user: HydratedDocument<IUser>) {
    user.resetToken = { issuedAt: new Date(), token: nanoid(32) };

    user.save().then(() => {
        const url = Deno.env.get("FRONTEND_URL")!;
        resend.emails.send({
            from: 'support@resend.vops.cc',
            to: user.email,
            subject: 'Password Reset Request',
            html: 'You requested a password reset. Click the link below to reset your password:<br><br>' +
                '<a href="' + url + '/reset-password?token=' + user.resetToken!.token + '">Reset Password</a><br><br>' +
                'If you did not request this, please ignore this email.'
        });
    }).catch((err) => {
        console.error("Error saving user reset token:", err);
    });
}
        

export class AuthRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account/auth");
        this.router.post("/login", this.login);
        this.router.post("/register", this.register);
        this.router.post("/google", this.googleLogin);
        this.router.get("/verify-email", authMiddleware, this.verifyEmail);
        this.router.get("/resend-verification", authMiddleware, this.resendVerificationEmail);
        this.router.post("/request-reset", this.requestReset);
        this.router.post("/reset-password", this.resetPassword);
    }

    private login = async (ctx: RouterContext<"/login">) => {
        const email: string = await this.getBodyValue(ctx, "email");
        const password: string = await this.getBodyValue(ctx, "password");
        if (!email || !password) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing email or password");
        
        const user = await User.findOne({ email }).select("+passwordHash");
        if (!user) return ServiceError.ACCOUNT.INVALID_CREDENTIALS.send(ctx);
        
        // google-only accounts have no password to check
        if (!user.passwordHash) return ServiceError.ACCOUNT.INVALID_CREDENTIALS.send(ctx);

        const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordValid) return ServiceError.ACCOUNT.INVALID_CREDENTIALS.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = {
            message: "Login successful!",
            id: user._id,
            token: createAuthToken(user._id.toString(), user.email, user.roles, ctx.request.ip),
        };
    }

    // sign in / sign up with a google id token, only the allowed domain (lakeheadu.ca) gets in
    private googleLogin = async (ctx: RouterContext<"/google">) => {
        const idToken: string = await this.getBodyValue(ctx, "idToken");
        if (!idToken) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing idToken");

        let claims;
        try {
            claims = await google.verify(idToken);
        } catch {
            return ServiceError.COMMON.UNAUTHORIZED.send(ctx);
        }

        const allowedDomain = (Deno.env.get("GOOGLE_ALLOWED_DOMAIN") || "lakeheadu.ca").toLowerCase();
        const email = (claims.email || "").toLowerCase();
        const domain = email.split("@")[1];

        if (claims.email_verified !== true) return ServiceError.ACCOUNT.EMAIL_NOT_VERIFIED.send(ctx);
        // hd is google's workspace domain, the email check covers a missing/forged hd
        if (claims.hd !== allowedDomain || domain !== allowedDomain) return ServiceError.ACCOUNT.DOMAIN_NOT_ALLOWED.send(ctx, allowedDomain);

        // an existing account (even a password one) is linked by email
        let user = await User.findOne({ email });
        let created = false;

        if (user) {
            // a school can hand an old email to a new Google account, that must not take over the old user
            if (user.googleId && user.googleId !== claims.sub) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

            user.lastLoginAt = new Date();
            user.googleId = claims.sub;
            // google just proved they own this address
            user.emailVerified = true;
            user.emailToken = undefined;
            await user.save();
        } else {
            const [first, ...rest] = (claims.name || "").split(" ");
            const school = await School.findOne({ emailDomains: domain });

            try {
                user = await User.create({
                    email,
                    googleId: claims.sub,
                    firstName: claims.given_name || first || "Student",
                    lastName: claims.family_name || rest.join(" ") || "-",
                    roles: ["student"],
                    emailVerified: true,
                    school: school?._id.toString(),
                    lastLoginAt: new Date(),
                });
                created = true;
            } catch (error) {
                console.error("Error creating google user:", error);
                return ServiceError.COMMON.SERVER_ERROR.send(ctx, "Failed to create user");
            }
        }

        ctx.response.status = created ? 201 : 200;
        ctx.response.body = {
            message: created ? "User registered successfully!" : "Login successful!",
            id: user._id,
            token: createAuthToken(user._id.toString(), user.email, user.roles, ctx.request.ip),
            created,
        };
    }

    private register = async (ctx: RouterContext<"/register">) => {
        const email: string = await this.getBodyValue(ctx, "email");
        const password: string = await this.getBodyValue(ctx, "password");
        const firstName: string = await this.getBodyValue(ctx, "firstName");
        const lastName: string = await this.getBodyValue(ctx, "lastName");
        const schoolId: string = await this.getBodyValue(ctx, "school"); // OPTION CHECKS EMAIL
        const startStudyYear: number = await this.getBodyValue(ctx, "startStudyYear");
        const endStudyYear: number = await this.getBodyValue(ctx, "endStudyYear");

        if (!email || !password || !firstName || !lastName || !startStudyYear || !endStudyYear) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing required fields");

        const existingUser = await User.findOne({ email });
        if (existingUser) return ServiceError.ACCOUNT.EMAIL_ALREADY_REGISTERED.send(ctx);

        let school;
        if (schoolId && !isValidObjectId(schoolId)) {
            school = await School.findById(schoolId);
            if (!school) return ServiceError.COMMON.NOT_FOUND.send(ctx, "School not found");

            const emailDomain = email.split("@")[1].toLowerCase();
            if (!school.emailDomains.includes(emailDomain)) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Email domain does not match " + school.name);
        } else {
            const emailDomain = email.split("@")[1].toLowerCase();

            if (emailDomain !== "example.com") {
                school = await School.findOne({ emailDomains: emailDomain });
                if (!school) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Email domain does not match any registered school");
            } else {
                school = await School.findOne();
            }
        }
        

        const passwordHash = await bcrypt.hash(password, 10);

        try {
            const newUser = await User.create({
                email,
                passwordHash,
                firstName,
                lastName,
                roles: ["student"],
                emailVerified: false,
                school: school!._id.toString(),
                startStudyYear,
                endStudyYear,
                emailToken: nanoid(6),
            });

            sendEmailVerification(newUser);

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

        ctx.response.status = 200;
        ctx.response.body = { message: "Email verified successfully!" };
    }

    private resendVerificationEmail = async (ctx: RouterContext<"/resend-verification">) => {
        const user: HydratedDocument<IUser> = ctx.state.user!;
        if (user.emailVerified) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Email already verified");
        console.log("Resending verification email to:", user.email);

        user.emailToken = nanoid(6);
        await user.save();

        sendEmailVerification(user);

        ctx.response.status = 200;
        ctx.response.body = { message: "Verification email resent successfully" };
    }

    private requestReset = async (ctx: RouterContext<"/request-reset">) => {
        const email: string = await this.getBodyValue(ctx, "email");
        if (!email) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing email");

        const user = await User.findOne({ email });
        if (user) {
            if (!user.emailVerified) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Email not verified");

            // make sure the user hasn't requested a reset in the last X min
            if (user.resetToken && user.resetToken.issuedAt && (new Date().getTime() - user.resetToken.issuedAt.getTime()) < RESET_COOLDOWN) {
                return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Please wait before requesting another password reset!");
            }

            issuePasswordReset(user);
        }

        ctx.response.status = 200;
        ctx.response.body = { message: "If the email exists, a password reset link has been sent." };
    }

    private resetPassword = async (ctx: RouterContext<"/reset-password">) => {
        const token: string = await this.getBodyValue(ctx, "token");
        const newPassword: string = await this.getBodyValue(ctx, "newPassword");
        if (!token || !newPassword) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing token or new password");

        const user = await User.findOne({ "resetToken.token": token });
        if (!user) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid token");
        if (!user.resetToken || !user.resetToken.issuedAt) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid token");
        if ((new Date().getTime() - user.resetToken.issuedAt.getTime()) > RESET_COOLDOWN) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Token has expired");

        user.resetToken = undefined;
        user.passwordHash = await bcrypt.hash(newPassword, 10);
        await user.save();
        
        ctx.response.status = 200;
        ctx.response.body = { message: "Password reset successfully!" };
    }
}