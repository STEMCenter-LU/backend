import type { Email } from "@common/mail.ts";

// the account service's emails, written for university inboxes (Microsoft 365 / Google Workspace):
// - plain text and html with the same content, a short honest subject, no images, tracking pixels or shorteners
// - the full link is printed as text too, so a Safe Links rewrite or a blocked button still leaves something to copy
// - no tokens that a link scanner can use up: confirming is a button press on the page, the reset link only opens a form
// - says who it's from and why, so a student (or IT) can tell it apart from phishing

type Template = Omit<Email, "to">;

const BRAND = "STEM Center";

export function verifyEmail(firstName: string, url: string): Template {
    return build({
        tag: "verify-email",
        subject: `Confirm your ${BRAND} email`,
        url,
        greeting: `Hi ${firstName},`,
        lines: [`Confirm your school email to finish setting up your ${BRAND} account.`],
        button: "Confirm my email",
        after: ["The link works once and expires in 24 hours."],
        footer: `You're getting this because someone signed up for ${BRAND} with this address. If it wasn't you, ignore this email and no account will be activated.`,
    });
}

export function resetPassword(firstName: string, url: string): Template {
    return build({
        tag: "reset-password",
        subject: `Reset your ${BRAND} password`,
        url,
        greeting: `Hi ${firstName},`,
        lines: [`We got a request to reset the password for your ${BRAND} account.`],
        button: "Choose a new password",
        after: ["The link works once and expires in 1 hour. Setting a new password signs you out on your other devices."],
        footer: "If you didn't ask for this, ignore this email. Your password stays the same.",
    });
}

export function alreadyRegistered(firstName: string, url: string): Template {
    return build({
        tag: "already-registered",
        subject: `You already have a ${BRAND} account`,
        url,
        greeting: `Hi ${firstName},`,
        lines: [`Someone tried to create a ${BRAND} account with this address, but you already have one.`],
        button: "Sign in",
        after: ['Forgot your password? Choose "Forgot password?" on the sign-in page.'],
        footer: "If this wasn't you, you can ignore this email. Nothing about your account has changed.",
    });
}

interface Parts {
    tag: string;
    subject: string;
    url: string;
    greeting: string;
    lines: string[];
    button: string;
    after: string[];
    footer: string;
}

function build({ tag, subject, url, greeting, lines, button, after, footer }: Parts): Template {
    const text = [greeting, "", ...lines, "", `${button}: ${url}`, "", ...after, "", "--", footer, "", BRAND].join("\n");

    const p = (line: string) => `<p style="margin:0 0 16px">${escape(line)}</p>`;
    const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#1a1a1a;font:16px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto">
${p(greeting)}
${lines.map(p).join("\n")}
<p style="margin:24px 0"><a href="${escape(url)}" style="display:inline-block;padding:12px 20px;background:#00543c;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600">${escape(button)}</a></p>
<p style="margin:0 0 16px;font-size:14px;color:#555555">Or copy this link into your browser:<br><a href="${escape(url)}" style="color:#00543c;word-break:break-all">${escape(url)}</a></p>
${after.map(p).join("\n")}
<hr style="border:0;border-top:1px solid #e5e5e5;margin:24px 0">
<p style="margin:0;font-size:13px;color:#666666">${escape(footer)}</p>
<p style="margin:8px 0 0;font-size:13px;color:#666666">${BRAND}</p>
</div>
</body>
</html>`;

    return { tag, subject, text, html, url };
}

function escape(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
