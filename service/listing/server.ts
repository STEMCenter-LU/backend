import { Service } from "@common/service.ts";
import { ListingRouter } from "@service/listing/route/listing.ts";

const service = new Service("Listing", Deno.env.get("MONGO_CONNECTION"));

service.register(new ListingRouter());
service.serve();