import { Service } from "@common/serviceBase.ts";

const service = new Service("Account");

// testing
Deno.env.set("ACCOUNT_SERVICE_PORT", "3000");

service.serve("ACCOUNT_SERVICE_PORT");