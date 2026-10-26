import type { Context as OakContext } from "@oak/oak";

// shared by every service's routes

// bad or missing JSON => null, the route answers with its own 4xx instead of the catch-all 500
// deno-lint-ignore no-explicit-any
export async function readJson(ctx: OakContext): Promise<any> {
    try {
        return await ctx.request.body.json();
    } catch {
        return null;
    }
}

// { success: false, message } plus a machine-readable code or per-field errors when there are any
export function fail(ctx: OakContext, status: number, message: string, extra: { code?: string; errors?: Record<string, string> } = {}) {
    ctx.response.status = status;
    ctx.response.body = { success: false, message, ...extra };
}

// mongoose ValidationError => { field: message } for a 400, null for any other error
export function validationErrors(err: unknown): Record<string, string> | null {
    if ((err as { name?: string })?.name !== "ValidationError") return null;
    const errors: Record<string, string> = {};
    for (const [path, detail] of Object.entries((err as { errors: Record<string, { message: string }> }).errors)) {
        errors[path.split(".")[0]] = detail.message;
    }
    return errors;
}

// plain text for storing (NFR-03): no HTML tags or control characters, newlines kept, trimmed
export function cleanText(value: unknown): string {
    if (typeof value !== "string") return "";
    return value
        .replace(/<[^>]*>/g, "")
        // deno-lint-ignore no-control-regex
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
        .trim();
}
