import { Middleware } from "@oak/oak";
import jwt from "jsonwebtoken";
import { ServiceError } from "@common/error.ts";
import { User, IUser, UserRole } from "@common/model/user.ts";

function generateJWT(payload: object, expiresIn: string | number = "1h"): string {
    const secret = Deno.env.get("JWT_SECRET");
    if (!secret) throw new Error("No JWT secret");
    return jwt.sign(payload, secret, { expiresIn });
}

function verifyJWT(token: string): object | null {
    const secret = Deno.env.get("JWT_SECRET");
    if (!secret) throw new Error("No JWT secret");
    try {
        return jwt.verify(token, secret) as object;
    } catch (err) {
        console.error("JWT verification failed:", err);
        return null;
    }
}

interface AuthPayload {
    id: string;
    email: string;
    roles: string[];
    ip: string;
}

export function createAuthToken(id: string, email: string, roles: string[], ip: string): string {
    return generateJWT({ id, email, roles, ip });
}

export const authMiddleware: Middleware = async (ctx, next) => {
    const auth = ctx.request.headers.get("Authorization");
    if (!auth || !auth.toLowerCase().startsWith("bearer ")) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    const token = auth.substring(7);
    const payload = verifyJWT(token);
    if (!payload) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    const {id, email, roles, ip} = payload as AuthPayload;

    // not commited to this yet because ip may be weird on school networks, gonna leave this for now
    // if (ctx.request.ip !== ip) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    const user = await User.findById(id)
        .populate("school")
        .populate("program");
        
    if (!user) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    ctx.state.user = user;
    await next();
}

// ONLY USE THIS FOR WEBSOCKETS this allows token to be in the request args so ws://127.0.0.1/ws?token=TOKEN
export const authWebsocketMiddleware: Middleware = async (ctx, next) => {
    if (!ctx.isUpgradable) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    const token = ctx.request.url.searchParams.get("token");
    if (!token) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    const payload = verifyJWT(token);
    if (!payload) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    const { id } = payload as AuthPayload;

    const user = await User.findById(id); // probably dont need school here
    if (!user) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    ctx.state.user = user;
    await next();
};

export const roleMiddleware = (requiredRoles: UserRole[]): Middleware => {
    return async (ctx, next) => {
        const user: IUser = ctx.state.user;
        if (!user) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);
        if (!user.roles.some((role) => requiredRoles.includes(role))) {
            return ServiceError.COMMON.FORBIDDEN.send(ctx);
        }
        await next();
    };
}