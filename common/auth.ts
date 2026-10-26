import type { Context, Next } from "@oak/oak";
import type { Types } from "mongoose";
import { Session } from "@common/model/session.ts";
import { User } from "@common/model/user.ts";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const PBKDF2_ITERATIONS = 600_000; // OWASP's pbkdf2-sha256 recommendation
const encoder = new TextEncoder();

// passwords => "pbkdf2$<iterations>$<salt>$<hash>", web crypto only so no native deps
export async function hashPassword(password: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
    return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
    const [scheme, iterations, salt, hash] = stored.split("$");
    if (scheme !== "pbkdf2" || !iterations || !salt || !hash) return false;
    const actual = await pbkdf2(password, fromBase64(salt), Number(iterations));
    return timingSafeEqual(actual, fromBase64(hash));
}

// opaque bearer token, only its hash is saved so a leaked database can't sign anyone in
export async function createSession(userId: Types.ObjectId): Promise<string> {
    const token = randomToken();
    await Session.create({ user: userId, tokenHash: await sha256(token), expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
    return token;
}

export async function deleteSession(token: string) {
    await Session.deleteOne({ tokenHash: await sha256(token) });
}

// signs a user out everywhere, e.g. after a password reset
export async function deleteAllSessions(userId: Types.ObjectId) {
    await Session.deleteMany({ user: userId });
}

// 256 random bits, url-safe so it can sit in an emailed link
export function randomToken(): string {
    return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

// middleware => ctx.state.user and ctx.state.token for a valid Bearer token, 401 otherwise
// a session whose user is gone gets 404, the account no longer exists
export async function requireAuth(ctx: Context, next: Next) {
    const token = ctx.request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    const session = token ? await Session.findOne({ tokenHash: await sha256(token), expiresAt: { $gt: new Date() } }) : null;
    if (!session) {
        ctx.response.status = 401;
        ctx.response.body = { success: false, message: "Sign in to continue." };
        return;
    }

    const user = await User.findById(session.user);
    if (!user) {
        await session.deleteOne();
        ctx.response.status = 404;
        ctx.response.body = { success: false, message: "Account not found." };
        return;
    }

    ctx.state.user = user;
    ctx.state.token = token;
    await next();
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
    return new Uint8Array(bits);
}

export async function sha256(value: string): Promise<string> {
    return toBase64(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}

function toBase64(bytes: Uint8Array): string {
    return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
    return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
