// OpenAPI spec for the account service, served at /api/v1/account/docs
// keep it in step with routes/ and ACCOUNT.md when a route changes

const json = (schema: object) => ({ "application/json": { schema } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const response = (description: string, schema: object) => ({ description, content: json(schema) });
const body = (schema: object) => ({ required: true, content: json(schema) });

const messageResponse = (description: string, example: string) =>
    response(description, { allOf: [ref("Message")], example: { success: true, message: example } });
const errorResponse = (description: string, example: string, extra: object = {}) =>
    response(description, { allOf: [ref("Error")], example: { success: false, message: example, ...extra } });

const unauthorized = errorResponse("No token, or it's expired or revoked", "Sign in to continue.");
const invalidLink = (what: string) => errorResponse(`Token unknown, used or expired`, `This ${what} link is invalid or has expired.`);

const emailBody = body({
    type: "object",
    required: ["email"],
    properties: { email: { type: "string", format: "email", example: "ada@lakeheadu.ca" } },
});

export const accountSpec = {
    openapi: "3.0.3",
    info: {
        title: "STEM Center account service",
        version: "1.0.0",
        description: [
            "Accounts, sign-in and email confirmation.",
            "",
            "**Tokens**: login returns an opaque bearer token that lasts 7 days. Send it as `Authorization: Bearer <token>`; logging out or resetting the password revokes it.",
            "",
            "**Emails**: links point at the frontend (`FRONTEND_URL`), which posts the token back to the API. They're sent through Resend when `RESEND_API_KEY` and `EMAIL_FROM` are set; with `EMAIL_OUTBOX` set they're appended to that file as JSON lines instead, and with neither they're logged.",
            "",
            "**Privacy**: register, resend-verification and forgot-password give the same answer whether or not an account exists.",
        ].join("\n"),
    },
    servers: [{ url: "/", description: "This service" }],
    // public unless an operation says otherwise
    security: [],
    tags: [
        { name: "Account", description: "The signed-in user" },
        { name: "Auth", description: "Signing up, in and out" },
        { name: "Email", description: "Confirming emails and resetting passwords from emailed links" },
        { name: "Development", description: "Only exists when the service runs with `DEV_LOGIN=true`" },
    ],
    paths: {
        "/api/v1/account": {
            get: {
                tags: ["Account"],
                summary: "Get the signed-in user",
                operationId: "getAccount",
                security: [{ bearerAuth: [] }],
                responses: {
                    200: response("The signed-in user", {
                        type: "object",
                        required: ["success", "user"],
                        properties: { success: { type: "boolean", example: true }, user: ref("User") },
                    }),
                    401: unauthorized,
                    404: errorResponse("The token's account has been deleted", "Account not found."),
                },
            },
            post: {
                tags: ["Account"],
                summary: "Edit your own profile",
                description:
                    "Send just the fields that change. `email`, `school` and `roles` are ignored: the school comes from the email, roles are an admin's call. An empty `location` clears it.",
                operationId: "updateAccount",
                security: [{ bearerAuth: [] }],
                requestBody: body(ref("AccountUpdate")),
                responses: {
                    200: response("The updated user", {
                        type: "object",
                        required: ["success", "user"],
                        properties: { success: { type: "boolean", example: true }, user: ref("User") },
                    }),
                    400: errorResponse("A field is invalid", "Tuesday has times that overlap.", {
                        errors: { availability: "Tuesday has times that overlap." },
                    }),
                    401: unauthorized,
                },
            },
        },
        "/api/v1/account/auth/register": {
            post: {
                tags: ["Auth"],
                summary: "Create an account",
                description:
                    "Emails a confirmation link that lasts 24 hours. An email that's already taken gets the same 200: an unconfirmed account is sent a new link, a confirmed one a \"you already have an account\" email.",
                operationId: "register",
                requestBody: body(ref("RegisterRequest")),
                responses: {
                    200: messageResponse("Account created, or the email was already taken", "Check your school inbox for a link to confirm your email."),
                    400: response("One or more fields are invalid", {
                        allOf: [ref("ValidationError")],
                        example: {
                            success: false,
                            message: "Finish can't be before you started.",
                            errors: { endStudyYear: "Finish can't be before you started." },
                        },
                    }),
                    502: errorResponse("The email couldn't be sent, signing up again sends a fresh link", "We couldn't send your confirmation email. Try again in a minute."),
                },
            },
        },
        "/api/v1/account/auth/login": {
            post: {
                tags: ["Auth"],
                summary: "Sign in",
                operationId: "login",
                requestBody: body({
                    type: "object",
                    required: ["email", "password"],
                    properties: {
                        email: { type: "string", format: "email", example: "ada@lakeheadu.ca" },
                        password: { type: "string", format: "password" },
                    },
                }),
                responses: {
                    200: response("Signed in", ref("AuthResponse")),
                    401: errorResponse("Unknown email or wrong password", "Email or password is incorrect."),
                    403: response("Email not confirmed yet, or the account is suspended", {
                        allOf: [ref("Error")],
                        example: {
                            success: false,
                            message: "Confirm your email before signing in. Use the link we sent to your school inbox.",
                            code: "EMAIL_UNVERIFIED",
                        },
                    }),
                },
            },
        },
        "/api/v1/account/auth/logout": {
            post: {
                tags: ["Auth"],
                summary: "Sign out",
                description: "Revokes the token used for this request. Other devices stay signed in.",
                operationId: "logout",
                security: [{ bearerAuth: [] }],
                responses: {
                    200: messageResponse("Signed out", "Signed out."),
                    401: unauthorized,
                },
            },
        },
        "/api/v1/account/auth/verify-email": {
            post: {
                tags: ["Email"],
                summary: "Confirm an email",
                description: "Takes the token from the emailed link. The frontend sends it on a button press, so mail scanners that open links can't use it up. Each token works once.",
                operationId: "verifyEmail",
                requestBody: body({ type: "object", required: ["token"], properties: { token: { type: "string" } } }),
                responses: {
                    200: messageResponse("Email confirmed", "Email confirmed. You can sign in now."),
                    400: invalidLink("confirmation"),
                },
            },
        },
        "/api/v1/account/auth/verify-email/{token}": {
            get: {
                tags: ["Email"],
                summary: "Confirm an email (link form)",
                description: "Same as the POST, for a link opened straight against the API.",
                operationId: "verifyEmailLink",
                parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
                responses: {
                    200: messageResponse("Email confirmed", "Email confirmed. You can sign in now."),
                    400: invalidLink("confirmation"),
                },
            },
        },
        "/api/v1/account/auth/resend-verification": {
            post: {
                tags: ["Email"],
                summary: "Send a new confirmation link",
                description: "Only sends when there's an unconfirmed account for the email, and cancels the earlier link. Always answers 200.",
                operationId: "resendVerification",
                requestBody: emailBody,
                responses: {
                    200: messageResponse("Sent if there's an unconfirmed account", "Check your school inbox for a link to confirm your email."),
                },
            },
        },
        "/api/v1/account/auth/forgot-password": {
            post: {
                tags: ["Email"],
                summary: "Email a password reset link",
                description: "The link lasts 1 hour. Always answers 200.",
                operationId: "forgotPassword",
                requestBody: emailBody,
                responses: {
                    200: messageResponse("Sent if the account exists", "If an account uses that email, we've sent a link to reset the password."),
                },
            },
        },
        "/api/v1/account/auth/reset-password": {
            post: {
                tags: ["Email"],
                summary: "Set a new password",
                description: "Takes the token from the reset link. Signs the user out on every device and marks the email confirmed.",
                operationId: "resetPassword",
                requestBody: body({
                    type: "object",
                    required: ["token", "password"],
                    properties: { token: { type: "string" }, password: ref("Password") },
                }),
                responses: {
                    200: messageResponse("Password updated", "Password updated."),
                    400: response("The password misses a rule, or the link is invalid or expired", {
                        oneOf: [ref("ValidationError"), ref("Error")],
                        example: { success: false, message: "This reset link is invalid or has expired." },
                    }),
                },
            },
        },
        "/api/v1/account/auth/dev-login": {
            post: {
                tags: ["Development"],
                summary: "Sign in as a seeded dev account",
                description:
                    "Creates (first time) and signs in as a confirmed Computer Science (HBSc) student at Lakehead, `dev-<role>@lakeheadu.ca`, with the chosen role. 404s unless the service runs with `DEV_LOGIN=true`.",
                operationId: "devLogin",
                requestBody: body({
                    type: "object",
                    properties: { role: { type: "string", enum: ["student", "moderator", "admin"], default: "student" } },
                }),
                responses: {
                    200: response("Signed in", ref("AuthResponse")),
                    400: errorResponse("Unknown role", "Unknown role, use one of: student, moderator, admin"),
                    404: { description: "Dev login is off" },
                },
            },
        },
    },
    components: {
        securitySchemes: {
            bearerAuth: { type: "http", scheme: "bearer", description: "The token from login or dev-login" },
        },
        schemas: {
            Message: {
                type: "object",
                required: ["success", "message"],
                properties: { success: { type: "boolean", example: true }, message: { type: "string" } },
            },
            Error: {
                type: "object",
                required: ["success", "message"],
                properties: {
                    success: { type: "boolean", example: false },
                    message: { type: "string", description: "Written for people, the frontend shows it as-is" },
                    code: { type: "string", enum: ["EMAIL_UNVERIFIED", "SUSPENDED"], description: "Machine-readable reason, when there is one" },
                },
            },
            ValidationError: {
                allOf: [
                    ref("Error"),
                    {
                        type: "object",
                        required: ["errors"],
                        properties: {
                            errors: {
                                type: "object",
                                description: "A message for each invalid field, keyed by field name",
                                additionalProperties: { type: "string" },
                            },
                        },
                    },
                ],
            },
            Password: {
                type: "string",
                format: "password",
                minLength: 8,
                maxLength: 128,
                description: "At least one uppercase letter, one number and one special character",
                example: "Amber-lantern-7",
            },
            RegisterRequest: {
                type: "object",
                required: ["email", "password", "firstName", "lastName", "school", "program", "startStudyYear", "endStudyYear"],
                properties: {
                    email: { type: "string", format: "email", example: "ada@lakeheadu.ca" },
                    password: ref("Password"),
                    firstName: { type: "string", maxLength: 50, example: "Ada" },
                    lastName: { type: "string", maxLength: 50, example: "Lovelace" },
                    school: { type: "string", description: "School slug, until schools are a model", example: "lakehead-university" },
                    program: { type: "string", description: "Program slug, until programs are a model", example: "computer-science-hbsc" },
                    startStudyYear: { type: "integer", minimum: 2000, maximum: 2400, example: 2024 },
                    endStudyYear: { type: "integer", minimum: 2000, maximum: 2400, description: "Not before startStudyYear", example: 2028 },
                },
            },
            AuthResponse: {
                type: "object",
                required: ["success", "token", "user"],
                properties: {
                    success: { type: "boolean", example: true },
                    token: { type: "string", description: "Opaque bearer token, valid for 7 days" },
                    user: ref("User"),
                },
            },
            Availability: {
                type: "array",
                description: "Always the seven days, Monday first. Times are minutes from midnight (0 = 00:00, 1440 = the next midnight), on the quarter hour, sorted and not overlapping, at most 12 a day.",
                minItems: 7,
                maxItems: 7,
                items: {
                    type: "object",
                    required: ["day", "slots"],
                    properties: {
                        day: { type: "string", enum: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] },
                        slots: {
                            type: "array",
                            maxItems: 12,
                            items: {
                                type: "object",
                                required: ["start", "end"],
                                properties: {
                                    start: { type: "integer", minimum: 0, maximum: 1440, example: 540 },
                                    end: { type: "integer", minimum: 0, maximum: 1440, example: 720 },
                                },
                            },
                        },
                    },
                },
            },
            AccountUpdate: {
                type: "object",
                properties: {
                    firstName: { type: "string", maxLength: 50 },
                    lastName: { type: "string", maxLength: 50 },
                    program: { type: "string", example: "computer-science-hbsc" },
                    startStudyYear: { type: "integer", minimum: 2000, maximum: 2400 },
                    endStudyYear: { type: "integer", minimum: 2000, maximum: 2400 },
                    location: { type: "string", maxLength: 100, example: "Thunder Bay campus" },
                    availability: ref("Availability"),
                },
            },
            User: {
                type: "object",
                description: "Never includes the password hash",
                properties: {
                    _id: { type: "string", example: "6ade1464c3c58325143f6588" },
                    email: { type: "string", format: "email" },
                    emailVerified: { type: "boolean" },
                    firstName: { type: "string" },
                    lastName: { type: "string" },
                    roles: { type: "array", items: { type: "string", enum: ["student", "moderator", "admin"] } },
                    school: { type: "string", example: "lakehead-university" },
                    program: { type: "string", example: "computer-science-hbsc" },
                    courses: { type: "array", items: { type: "string" } },
                    startStudyYear: { type: "integer" },
                    endStudyYear: { type: "integer" },
                    isAlumni: { type: "boolean", description: "endStudyYear is before this year" },
                    suspended: { type: "boolean" },
                    suspendedUntil: { type: "string", format: "date-time" },
                    suspensionReason: { type: "string" },
                    location: { type: "string" },
                    availability: ref("Availability"),
                    avatarUrl: { type: "string" },
                    bio: { type: "string" },
                    rating: {
                        type: "object",
                        properties: { average: { type: "number", minimum: 0, maximum: 5 }, count: { type: "integer", minimum: 0 } },
                    },
                    lastLoginAt: { type: "string", format: "date-time" },
                    createdAt: { type: "string", format: "date-time" },
                    updatedAt: { type: "string", format: "date-time" },
                },
            },
        },
    },
};
