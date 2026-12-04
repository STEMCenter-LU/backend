import { Context } from '@oak/oak';

export interface IErrorResponse {
    message: string;
    service: string;
}

export class Error {
    private status: number;
    private error: IErrorResponse;

    constructor(status: number, errorMessage: string) {
        this.status = status;
        this.error = {
            message: errorMessage,
            service: "unknown", // set by send
        }
    }

    // take message vars as extra args and add them to the error object
    public send(ctx: Context, ...messageVars: string[]) {
        this.error.service = ctx.state.service.toLowerCase() || "unknown";

        // args
        let message = this.error.message;
        if (messageVars.length > 0) {
            message = this.error.message.replace(/{(\d+)}/g, (match, index) => {
                return typeof messageVars[index] !== 'undefined' ? messageVars[index] : match;
            });
        }

        ctx.response.status = this.status;
        ctx.response.body = {
            error: message,
            service: this.error.service,
            serverTime: new Date().toISOString(),
        }
    }
}

export const ServiceError = {
    COMMON: {
        UNAUTHORIZED: new Error(401, "You must be logged in to access this resource."),
        FORBIDDEN: new Error(403, "You do not have permission to access this resource."),
        SERVER_ERROR: new Error(500, "An error occurred while processing your request."),
        NOT_FOUND: new Error(404, "The requested resource was not found."),
        MALFORMED_REQUEST: new Error(400, "{0}"),
    },
    ACCOUNT: {
        INVALID_CREDENTIALS: new Error(401, "Invalid email or password."),
        EMAIL_ALREADY_REGISTERED: new Error(409, "This email address is already registered."),
        EMAIL_NOT_VERIFIED: new Error(403, "Your email address has not been verified."),
        DOMAIN_NOT_ALLOWED: new Error(403, "Only Google accounts from a registered school can sign in."),
    },
    CHAT: {
        LISTING_NOT_FOUND: new Error(404, "The listing you are trying to chat about does not exist."),
        CHAT_ALREADY_EXISTS: new Error(409, "You already made a chat for this listing.")
    }
}