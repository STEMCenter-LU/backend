import { CreateEmailOptions, Resend } from "resend";

const resend = Deno.env.has("RESEND_API_KEY") ? new Resend(Deno.env.get("RESEND_API_KEY")!) : undefined;

export function sendEmail(email: { to: string; subject: string; html: string; }) {
    try {
        if (!resend) return; // test client

        resend.emails.send({
            from: 'support@resend.vops.cc',
            to: email.to,
            subject: email.subject,
            html: email.html
        });
    } catch (err) {
        console.error("Error sending email:", err);
    }
}