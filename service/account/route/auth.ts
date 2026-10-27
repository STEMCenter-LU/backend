import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User } from "@common/model/user.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";

export class AuthRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/account/auth");
    }
}