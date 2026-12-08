import { CreateEmailOptions, Resend } from "resend";

const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);

export function sendEmail(email: { to: string; subject: string; html: string; }) {
    try {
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