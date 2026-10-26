import { Service } from "@common/service.ts";
import { DocsRouter } from "@common/docs.ts";
import { checkMailConfig } from "@common/mail.ts";
import { accountSpec } from "@service/account/openapi.ts";
import { AccountRouter } from "@service/account/routes/account.ts";
import { AuthRouter } from "@service/account/routes/auth.ts";

checkMailConfig();

const service = new Service("Account", Deno.env.get("MONGO_CONNECTION"));

// before AccountRouter, so a future GET /:id never takes /auth or /docs
new AuthRouter(service);
new DocsRouter(service, "/api/v1/account", accountSpec);
new AccountRouter(service);

service.serve();
