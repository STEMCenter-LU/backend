import { dirname } from "node:path";

export interface Email {
    to: string;
    subject: string;
    text: string; // always sent: university filters (Microsoft 365, Google Workspace) score html-only mail as spam
    html?: string;
    url?: string; // the link the email is about, tests read it back from the outbox
    tag?: string; // what kind of email, shows up in Resend's logs (e.g. "verify-email")
}

// sending failed, the caller decides whether the user should hear about it
export class MailError extends Error {
    constructor(message: string, readonly status?: number) {
        super(message);
        this.name = "MailError";
    }
}

const RESEND_URL = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;
const RETRIES = 2;

// where every email goes, picked once from the environment:
// EMAIL_OUTBOX => append one JSON line per email to that file (full-stack tests read links from it)
// RESEND_API_KEY => really send through Resend, from EMAIL_FROM (an address on a domain verified in Resend)
// neither => log to the console, for local development
export async function sendEmail(email: Email) {
    const outbox = Deno.env.get("EMAIL_OUTBOX");
    if (outbox) {
        await Deno.mkdir(dirname(outbox), { recursive: true });
        await Deno.writeTextFile(outbox, JSON.stringify({ ...email, sentAt: new Date().toISOString() }) + "\n", { append: true });
        return;
    }

    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) {
        console.log(`[mail] to ${email.to}: ${email.subject}${email.url ? ` => ${email.url}` : ""}`);
        return;
    }

    await sendWithResend(apiKey, email);
}

// links in emails point at the frontend, which posts the token back here
export function frontendUrl(path: string): string {
    const base = Deno.env.get("FRONTEND_URL") ?? "http://localhost:3000";
    return new URL(path, base).toString();
}

// startup check, so a missing sender shows up when the service starts rather than on the first sign-up
export function checkMailConfig() {
    if (Deno.env.get("EMAIL_OUTBOX")) return console.log(`[mail] writing emails to ${Deno.env.get("EMAIL_OUTBOX")}`);
    if (!Deno.env.get("RESEND_API_KEY")) return console.log("[mail] RESEND_API_KEY not set, emails are logged here instead of sent");

    const from = Deno.env.get("EMAIL_FROM");
    if (!from) throw new Error("RESEND_API_KEY is set but EMAIL_FROM isn't, e.g. EMAIL_FROM=\"STEM Center <no-reply@mail.example.ca>\"");
    // Resend's shared test sender only delivers to the Resend account's own address, and has no SPF/DKIM
    // for our domain, so university filters quarantine it
    if (/@resend\.dev>?$/i.test(from)) console.warn("[mail] EMAIL_FROM uses resend.dev, which only reaches your own Resend account's inbox");
    if (/localhost|127\.0\.0\.1/.test(Deno.env.get("FRONTEND_URL") ?? "localhost")) {
        console.warn("[mail] FRONTEND_URL is localhost, links in emails only work on this machine");
    }
    console.log(`[mail] sending through Resend as ${from}`);
}

async function sendWithResend(apiKey: string, email: Email) {
    const replyTo = Deno.env.get("EMAIL_REPLY_TO");
    const payload = {
        from: Deno.env.get("EMAIL_FROM"),
        to: [email.to],
        subject: email.subject,
        text: email.text,
        ...(email.html && { html: email.html }),
        // a monitored inbox: replies to no-reply addresses bounce, and filters trust senders people can answer
        ...(replyTo && { reply_to: replyTo }),
        ...(email.tag && { tags: [{ name: "category", value: email.tag }] }),
    };
    // same key on every attempt, so a retry after a timeout can't send the email twice
    const idempotencyKey = crypto.randomUUID();

    for (let attempt = 0; ; attempt++) {
        let res: Response;
        try {
            res = await fetch(RESEND_URL, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    "Content-Type": "application/json",
                    "Idempotency-Key": idempotencyKey,
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
        } catch (err) {
            if (attempt < RETRIES) {
                await backoff(attempt);
                continue;
            }
            throw new MailError(`Resend unreachable: ${(err as Error).message}`);
        }

        if (res.ok) return;

        // 429 rate limit and 5xx are worth another go, anything else (bad key, unverified domain) won't fix itself
        const detail = await res.json().catch(() => null);
        if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
            await backoff(attempt, res.headers.get("Retry-After"));
            continue;
        }
        throw new MailError(`Resend ${res.status}: ${detail?.message ?? res.statusText}`, res.status);
    }
}

function backoff(attempt: number, retryAfter?: string | null) {
    const seconds = Number(retryAfter);
    const ms = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, 5000) : 500 * 2 ** attempt;
    return new Promise((resolve) => setTimeout(resolve, ms));
}
