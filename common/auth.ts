import { Middleware } from "@oak/oak";
import jwt from "jsonwebtoken";
import { ServiceError } from "@common/error.ts";
import { UserType } from "@common/model/user.ts";
import { HydratedDocument } from "mongoose";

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

export function createAuthToken(id: string, email: string, roles: string[], ip: string): string {
    return generateJWT({ id, email, roles, ip });
}

export const authMiddleware: Middleware = async (ctx, next) => {
    const auth = ctx.request.headers.get("Authorization");
    if (!auth || !auth.toLowerCase().startsWith("bearer ")) return ServiceError.COMMON.UNAUTHORIZED.send(ctx);

    next();
}