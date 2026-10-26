### Account Service Plan
Swagger docs: GET /api/v1/account/docs (spec at /api/v1/account/openapi.json, source in openapi.ts)
GET /api/v1/account -- gets logged in user
GET /api/v1/account/:id -- gets user by id (ADMIN)
POST /api/v1/account -- user settings (header: Authorization: Bearer <token>), send just the fields that change
body: any of {
    firstName: string (1-50), lastName: string (1-50), program: string (program id),
    startStudyYear: number, endStudyYear: number (2000-2400, end not before start, checked against the saved one),
    location: string (<=100, "" clears it),
    availability: [{ day: monday|tuesday|...|sunday, slots: [{ start: number, end: number }] }] (all seven days,
        minutes from midnight 0-1440 on the quarter hour, end after start, at most 12 per day, no overlaps; saved Monday first, sorted)
}
-- email, school and roles are ignored: the school comes from the email, roles are an admin's call
response: 200 { success: true, user } | 400 { success: false, message, errors: { [field]: message } } | 401
every user answers with availability as the seven days, empty slots until they set them
DELETE /api/v1/account/:id -- delete user account (ADMIN)

POST /api/v1/account/auth/register
body: {
    email: string, password: string,
    firstName: string, lastName: string,
    -- school and program are ID references to the other models, need to finisht hose first
    -- imagining a dropdown list of schools and programs, so the user can select from those and then form can send id
    school: string, program: string, startStudyYear: number, endStudyYear: number
}
-- school and program are the frontend's slugs (e.g. "lakehead-university") until those models exist
response: 200 { success: true, message } | 400 { success: false, message, errors: { [field]: message } }
-- same 200 for an email that's already taken (it gets a "you already have an account" email instead)

POST /api/v1/account/auth/login
body: { email: string, password: string }
response: 200 { success: true, token: string, user: User } | 401 { success: false, message: "Email or password is incorrect." }
| 403 { success: false, message, code: "EMAIL_UNVERIFIED" | "SUSPENDED" }

GET /api/v1/account/auth/verify-email/:token
response: 200 { success: true, message: "Email verified!" } | 400 { success: false, message: "Invalid or expired token" }

POST /api/v1/account/auth/verify-email
body: { token: string }
response: same as GET .../verify-email/:token, the frontend confirms with a button so mail scanners can't use up the link

POST /api/v1/account/auth/resend-verification
body: { email: string }
response: 200 { success: true, message } -- always, so it can't be used to find accounts

POST /api/v1/account/auth/logout
header: Authorization: Bearer <token>
response: 200 { success: true, message } | 401

POST /api/v1/account/auth/forgot-password
body: { email: string }
response: 200 { success: true, message } -- always, the reset link lasts 1 hour

POST /api/v1/account/auth/reset-password
body: { token: string, password: string }
response: 200 { success: true, message } | 400 { success: false, message, errors? } -- signs the user out everywhere

POST /api/v1/account/auth/dev-login (only when DEV_LOGIN=true, 404 otherwise)
body: { role: "student" | "moderator" | "admin" }
response: 200 { success: true, token, user } for a seeded verified dev account

Tokens: login tokens are opaque and stored as sha-256 hashes in the sessions collection (7 days),
email links use single-use hashed tokens in emailtokens (verify 24 hours, reset 1 hour).
Emails: sent through Resend when RESEND_API_KEY and EMAIL_FROM are set (EMAIL_REPLY_TO optional),
EMAIL_OUTBOX=<file> appends them as JSON lines instead (tests), neither => logged to the console.
Register answers 502 if its email can't be sent; resend-verification and forgot-password still answer 200 and log it.
Links point at FRONTEND_URL (default http://localhost:3000).
