### Account Service Plan
GET /api/v1/account -- gets logged in user
GET /api/v1/account/:id -- gets user by id (ADMIN)
POST /api/v1/account -- user settings
DELETE /api/v1/account/:id -- delete user account (ADMIN)
GET /api/v1/account/all -- gets every user, newest first (ADMIN)
PATCH /api/v1/account/:id/role -- sets a user's role, body: { role: "student" | "moderator" | "admin" }. admins can't change their own (ADMIN)

POST /api/v1/account/auth/register
body: {
    email: string, password: string,
    firstName: string, lastName: string,
    -- school and program are ID references to the other models, need to finisht hose first
    -- imagining a dropdown list of schools and programs, so the user can select from those and then form can send id
    school: string, program: string, startStudyYear: number, endStudyYear: number
}
response: 200 { success: true, message: "Check email or whatever message!" } | 500 { success: false, message: "Error message" }

POST /api/v1/account/auth/login
body: { email: string, password: string }
response: 200 { success: true, token: string, user: User } | 401 { success: false, message: "Invalid email or password" }

GET /api/v1/account/auth/verify-email?token=token
response: 200 { success: true, message: "Email verified!" } | 400 { success: false, message: "Invalid or expired token" }