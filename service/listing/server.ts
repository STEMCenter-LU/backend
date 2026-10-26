import { Service } from "@common/service.ts";
import { DocsRouter } from "@common/docs.ts";
import { listingSpec } from "@service/listing/openapi.ts";
import { ImageRouter } from "@service/listing/routes/images.ts";
import { ListingRouter } from "@service/listing/routes/listing.ts";

const service = new Service("Listing", Deno.env.get("MONGO_CONNECTION"));

// before ListingRouter, so /docs and /images are never taken for a listing id
new DocsRouter(service, "/api/v1/listings", listingSpec);
new ImageRouter(service);
new ListingRouter(service);

service.serve();
