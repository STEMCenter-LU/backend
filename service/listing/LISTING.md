### Listing Service
Run: `deno task listing-dev` (port from .env.listing, e.g. PORT=4002; MONGO_CONNECTION from .env, the same database as the account service)
Swagger docs: GET /api/v1/listings/docs (spec at /api/v1/listings/openapi.json, source in openapi.ts)

Every route needs `Authorization: Bearer <token>` from the account service's login; sessions live in the shared database.
A student only ever sees listings at their own school. `seller` and `school` come from the token, never the body.
Errors: 400 { success: false, message, errors: { [field]: message } } | 401 | 403 (not the seller) | 404 | 409

GET /api/v1/listings -- the marketplace: active listings at your school, newest first
query: seller=<userId> -- that student's listings instead (yours: every status but deleted, newest change first;
       someone else's: active, reserved and sold, for their profile)
       q, category, program, course -- narrow it down (q is keyword search, best match first)
       page (default 1), limit (default 24, max 100)
response: 200 { success: true, listings: Listing[], total, page, limit }, each listing's seller populated
          with { _id, firstName, lastName, program, rating }

GET /api/v1/listings/:id
response: 200 { success: true, listing } | 404 -- a removed listing only shows to its seller
          the seller is populated with { _id, firstName, lastName, program, rating, email }: the school email is only
          here, one listing at a time, so a student can contact the seller (the list above never includes it)

POST /api/v1/listings/images -- upload one photo for a listing (multipart/form-data, field `image`)
JPEG, PNG, WebP or GIF (checked by content, not name), up to 5 MB; stored in MongoDB GridFS (bucket listingImages)
response: 201 { success: true, image: { id, url: "/api/v1/listings/images/<id>" } } | 400 | 413 | 415
then send that url in a listing's images; a listing can only use photos its seller uploaded (400 otherwise)

GET /api/v1/listings/images/:id -- the photo, for signed-in students at the uploader's school (404 otherwise)
response: 200 the image bytes, Cache-Control: private, immutable

POST /api/v1/listings
body: {
    title: string (3-100), category: textbook|notes|lab-equipment|calculator|electronics|supplies|other,
    condition: new|like-new|good|fair|poor, priceCents: integer 0-1000000 (0 => free),
    description?: string (<=2000), isbn?: ISBN-10/13 (dashes ok, check digit verified),
    images?: [{ url: an uploaded photo's /api/v1/listings/images/<id>, or http(s), alt? }] (<=8),
    programs?: string[], courses?: string[]
}
response: 201 { success: true, listing }

PUT /api/v1/listings/:id -- seller only, send just the fields that change ("" clears description or isbn)
body: any of POST's fields, plus status: active|reserved|sold (sold is final)
response: 200 { success: true, listing } | 409 once sold or taken down by a moderator

DELETE /api/v1/listings/:id -- seller only, kept as status "deleted" for the seller's history
response: 200 { success: true, message: "Listing deleted." }

Text is stored without HTML tags or control characters (NFR-03).
Not yet: choosing a buyer when marking sold (ratings need it), moderator takedowns (US-11), deleting photos a listing no longer uses.
