import type { Context as OakContext } from "@oak/oak";
import type { Types } from "mongoose";
import { type Service, ServiceRouter } from "@common/service.ts";
import { User, USER_ROLES, type UserRole } from "@common/model/user.ts";
import { EmailToken, type EmailTokenPurpose } from "@common/model/emailToken.ts";
import {
    createSession,
    deleteAllSessions,
    deleteSession,
    hashPassword,
    randomToken,
    requireAuth,
    sha256,
    verifyPassword,
} from "@common/auth.ts";
import { fail, readJson } from "@common/http.ts";
import { frontendUrl, MailError, sendEmail } from "@common/mail.ts";
import * as emails from "@service/account/emails.ts";

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // the sign-up page promises 24 hours
const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

// shown as-is by the frontend
const CHECK_INBOX = "Check your school inbox for a link to confirm your email.";
const RESET_SENT = "If an account uses that email, we've sent a link to reset the password.";

// /api/v1/account/auth
export class AuthRouter extends ServiceRouter {
    constructor(service: Service) {
        super(service, "/api/v1/account/auth");

        // body: { email, password, firstName, lastName, school, program, startStudyYear, endStudyYear }
        // a taken email gets the same answer, so sign-up can't be used to find accounts
        this.router.post("/register", async (ctx) => {
            const body = await readJson(ctx);
            const { profile, errors } = validateProfile(body);
            if (Object.keys(errors).length) {
                return fail(ctx, 400, Object.values(errors)[0], { errors });
            }

            try {
                const existing = await User.findOne({ email: profile.email });
                if (existing) {
                    await (existing.emailVerified ? sendAlreadyRegistered(existing) : sendVerification(existing));
                } else {
                    const { password, ...fields } = profile;
                    const user = await User.create({ ...fields, passwordHash: await hashPassword(password) });
                    await sendVerification(user);
                }
            } catch (err) {
                // every sign-up sends an email, so this gives nothing away
                if (err instanceof MailError) {
                    console.error(`[mail] sign-up email to ${profile.email} failed: ${err.message}`);
                    return fail(ctx, 502, "We couldn't send your confirmation email. Try again in a minute.");
                }
                // two sign-ups for one email at once, the unique index lets one through
                if ((err as { code?: number }).code !== 11000) throw err;
            }
            ctx.response.body = { success: true, message: CHECK_INBOX };
        });

        // body: { token }, POSTed from a button so mail scanners opening the link don't use it up
        this.router.post("/verify-email", async (ctx) => {
            const body = await readJson(ctx);
            await verifyEmail(ctx, typeof body?.token === "string" ? body.token : "");
        });

        // ACCOUNT.md's original form
        this.router.get("/verify-email/:token", async (ctx) => {
            await verifyEmail(ctx, ctx.params.token);
        });

        // body: { email }, same answer whether or not there's an unconfirmed account for it
        this.router.post("/resend-verification", async (ctx) => {
            const body = await readJson(ctx);
            const user = await User.findOne({ email: normalizeEmail(body?.email) });
            if (user && !user.emailVerified) await quietly(sendVerification(user), user.email);
            ctx.response.body = { success: true, message: CHECK_INBOX };
        });

        this.router.post("/login", async (ctx) => {
            const body = await readJson(ctx);
            const email = normalizeEmail(body?.email);
            const password = typeof body?.password === "string" ? body.password : "";

            const user = email ? await User.findOne({ email }).select("+passwordHash") : null;
            if (!user || !(await verifyPassword(password, user.passwordHash))) {
                return fail(ctx, 401, "Email or password is incorrect.");
            }
            if (!user.emailVerified) {
                return fail(ctx, 403, "Confirm your email before signing in. Use the link we sent to your school inbox.", {
                    code: "EMAIL_UNVERIFIED",
                });
            }
            if (isSuspended(user)) {
                return fail(ctx, 403, "This account is suspended.", { code: "SUSPENDED" });
            }

            await signIn(ctx, user);
        });

        this.router.post("/logout", requireAuth, async (ctx) => {
            await deleteSession(ctx.state.token);
            ctx.response.body = { success: true, message: "Signed out." };
        });

        // body: { email }, same answer whether or not the account exists
        this.router.post("/forgot-password", async (ctx) => {
            const body = await readJson(ctx);
            const user = await User.findOne({ email: normalizeEmail(body?.email) });
            if (user) {
                const token = await issueToken(user._id, "reset-password", RESET_TTL_MS);
                const url = frontendUrl(`/reset-password?token=${token}`);
                await quietly(sendEmail({ to: user.email, ...emails.resetPassword(user.firstName, url) }), user.email);
            }
            ctx.response.body = { success: true, message: RESET_SENT };
        });

        // body: { token, password }, signs the user out everywhere
        this.router.post("/reset-password", async (ctx) => {
            const body = await readJson(ctx);
            const password = typeof body?.password === "string" ? body.password : "";
            const passwordError = checkPassword(password);
            if (passwordError) {
                return fail(ctx, 400, passwordError, { errors: { password: passwordError } });
            }

            const userId = await consumeToken(typeof body?.token === "string" ? body.token : "", "reset-password");
            const user = userId ? await User.findById(userId) : null;
            if (!user) {
                return fail(ctx, 400, "This reset link is invalid or has expired.");
            }

            // the link came to their inbox, so it confirms the email too
            await User.updateOne({ _id: user._id }, { passwordHash: await hashPassword(password), emailVerified: true });
            await deleteAllSessions(user._id);
            ctx.response.body = { success: true, message: "Password updated." };
        });

        // development only (DEV_LOGIN=true): signs in as a seeded verified student with the chosen role
        if (Deno.env.get("DEV_LOGIN") === "true") {
            this.router.post("/dev-login", async (ctx) => {
                const body = await readJson(ctx);
                const role = (body?.role ?? "student") as UserRole;
                if (!USER_ROLES.includes(role)) {
                    return fail(ctx, 400, `Unknown role, use one of: ${USER_ROLES.join(", ")}`);
                }

                const year = new Date().getFullYear();
                const user = await User.findOneAndUpdate(
                    { email: `dev-${role}@lakeheadu.ca` },
                    {
                        $setOnInsert: {
                            // random hash, the account can't be signed into with a password
                            passwordHash: await hashPassword(crypto.randomUUID()),
                            firstName: "Dev",
                            lastName: role[0].toUpperCase() + role.slice(1),
                            startStudyYear: year - 1,
                            endStudyYear: year + 3,
                        },
                        $set: {
                            emailVerified: true,
                            roles: [role],
                            suspended: false,
                            school: "lakehead-university",
                            program: "computer-science-hbsc",
                        },
                    },
                    { upsert: true, returnDocument: "after" },
                );

                await signIn(ctx, user);
            });
            console.log("Dev login enabled at POST /api/v1/account/auth/dev-login");
        }
    }
}

async function verifyEmail(ctx: OakContext, token: string) {
    const userId = await consumeToken(token, "verify-email");
    const user = userId ? await User.findByIdAndUpdate(userId, { emailVerified: true }) : null;
    if (!user) {
        return fail(ctx, 400, "This confirmation link is invalid or has expired.");
    }
    ctx.response.body = { success: true, message: "Email confirmed. You can sign in now." };
}

// deno-lint-ignore no-explicit-any
async function sendVerification(user: any) {
    const token = await issueToken(user._id, "verify-email", VERIFY_TTL_MS);
    const url = frontendUrl(`/verify-email?token=${token}`);
    await sendEmail({ to: user.email, ...emails.verifyEmail(user.firstName, url) });
}

// deno-lint-ignore no-explicit-any
async function sendAlreadyRegistered(user: any) {
    await sendEmail({ to: user.email, ...emails.alreadyRegistered(user.firstName, frontendUrl("/sign-in")) });
}

// logs a failed send instead of reporting it, for routes that answer the same whether or not an account exists
async function quietly(sending: Promise<void>, to: string) {
    try {
        await sending;
    } catch (err) {
        if (!(err instanceof MailError)) throw err;
        console.error(`[mail] email to ${to} failed: ${err.message}`);
    }
}

// a new link replaces any earlier one for the same purpose
async function issueToken(userId: Types.ObjectId, purpose: EmailTokenPurpose, ttlMs: number): Promise<string> {
    await EmailToken.deleteMany({ user: userId, purpose });
    const token = randomToken();
    await EmailToken.create({ user: userId, purpose, tokenHash: await sha256(token), expiresAt: new Date(Date.now() + ttlMs) });
    return token;
}

// single use: the token is deleted as it's checked
async function consumeToken(token: string, purpose: EmailTokenPurpose): Promise<Types.ObjectId | null> {
    if (!token) return null;
    const row = await EmailToken.findOneAndDelete({ tokenHash: await sha256(token), purpose, expiresAt: { $gt: new Date() } });
    return row?.user ?? null;
}

// deno-lint-ignore no-explicit-any
function validateProfile(body: any) {
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const profile = {
        email: normalizeEmail(body?.email),
        password: typeof body?.password === "string" ? body.password : "",
        firstName: text(body?.firstName),
        lastName: text(body?.lastName),
        school: text(body?.school),
        program: text(body?.program),
        startStudyYear: Number(body?.startStudyYear),
        endStudyYear: Number(body?.endStudyYear),
    };

    const errors: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) errors.email = "Enter a valid email address.";
    if (!profile.firstName || profile.firstName.length > 50) errors.firstName = "Enter your first name (up to 50 characters).";
    if (!profile.lastName || profile.lastName.length > 50) errors.lastName = "Enter your last name (up to 50 characters).";
    if (!profile.school) errors.school = "Choose your school.";
    if (!profile.program) errors.program = "Choose your program.";
    if (!isStudyYear(profile.startStudyYear)) errors.startStudyYear = "Choose the year you started.";
    if (!isStudyYear(profile.endStudyYear)) errors.endStudyYear = "Choose the year you expect to finish.";
    else if (profile.endStudyYear < profile.startStudyYear) errors.endStudyYear = "Finish can't be before you started.";
    const passwordError = checkPassword(profile.password);
    if (passwordError) errors.password = passwordError;

    return { profile, errors };
}

function isStudyYear(year: number): boolean {
    return Number.isInteger(year) && year >= 2000 && year <= 2400;
}

// same rules as the frontend's password checklist
function checkPassword(password: string): string | null {
    if (password.length > 128) return "Use at most 128 characters.";
    const missing = [
        password.length >= 8 ? null : "at least 8 characters",
        /\p{Lu}/u.test(password) ? null : "one uppercase letter",
        /\p{N}/u.test(password) ? null : "one number",
        /[^\p{L}\p{N}\s]/u.test(password) ? null : "one special character",
    ].filter(Boolean);
    if (!missing.length) return null;
    return `Password needs ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.`;
}

function normalizeEmail(value: unknown): string {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// deno-lint-ignore no-explicit-any
async function signIn(ctx: OakContext, user: any) {
    user.lastLoginAt = new Date();
    await user.save();
    const token = await createSession(user._id);
    ctx.response.body = { success: true, token, user };
}

// deno-lint-ignore no-explicit-any
function isSuspended(user: any): boolean {
    if (!user.suspended) return false;
    return !user.suspendedUntil || user.suspendedUntil > new Date();
}
