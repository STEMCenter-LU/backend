import { Service } from "@common/service.ts";

const service = new Service("Account", Deno.env.get("MONGO_CONNECTION"));

// TODO: routers

service.serve();