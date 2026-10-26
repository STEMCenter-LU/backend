// OpenAPI spec for the listing service, served at /api/v1/listings/docs
// keep it in step with routes/ and LISTING.md when a route changes

import { LISTING_CATEGORIES, LISTING_CONDITIONS, LISTING_MAX_IMAGES, LISTING_STATUSES } from "@common/model/listing.ts";

const json = (schema: object) => ({ "application/json": { schema } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const response = (description: string, schema: object) => ({ description, content: json(schema) });
const body = (schema: object) => ({ required: true, content: json(schema) });
const errorResponse = (description: string, example: string) =>
    response(description, { allOf: [ref("Error")], example: { success: false, message: example } });

const unauthorized = errorResponse("No token, or it's expired or revoked", "Sign in to continue.");
const notFound = errorResponse("No such listing at your school, or it was deleted", "Listing not found.");
const notSeller = errorResponse("Signed in, but not the listing's seller", "Only the seller can change this listing.");
const invalid = response("A field is missing or invalid", ref("ValidationError"));
const idParam = { name: "id", in: "path", required: true, schema: { type: "string" }, description: "Listing id" };
const listingResponse = (description: string) =>
    response(description, {
        type: "object",
        required: ["success", "listing"],
        properties: { success: { type: "boolean", example: true }, listing: ref("Listing") },
    });

const itemProperties = {
    title: { type: "string", minLength: 3, maxLength: 100, example: "Calculus: Early Transcendentals, 9th ed." },
    description: { type: "string", maxLength: 2000, description: "HTML tags are stripped", example: "Light pencil notes in ch. 2-4." },
    category: { type: "string", enum: LISTING_CATEGORIES, example: "textbook" },
    condition: { type: "string", enum: LISTING_CONDITIONS, example: "good" },
    priceCents: { type: "integer", minimum: 0, maximum: 1_000_000, description: "Whole cents, 0 => free", example: 6000 },
    isbn: { type: "string", description: "ISBN-10 or ISBN-13, dashes and spaces dropped, check digit verified", example: "9781337613927" },
    images: {
        type: "array",
        maxItems: LISTING_MAX_IMAGES,
        items: { type: "object", required: ["url"], properties: { url: { type: "string", format: "uri" }, alt: { type: "string", maxLength: 200 } } },
    },
    programs: { type: "array", maxItems: 20, items: { type: "string" }, example: ["computer-science-hbsc"] },
    courses: { type: "array", maxItems: 20, items: { type: "string" }, example: ["lakehead-university:math-1031"] },
};

export const listingSpec = {
    openapi: "3.0.3",
    info: {
        title: "STEM Center listing service",
        version: "1.0.0",
        description: [
            "The marketplace: students list textbooks, notes and equipment for others at their school.",
            "",
            "**Auth**: every route needs the bearer token from the account service's login. A listing is only ever visible to students at its school, and `seller`/`school` always come from the token, never the body.",
            "",
            "**Lifecycle**: `active` → `reserved` ⇄ `active` → `sold` (final). Deleting keeps the listing as `deleted` for the seller's history; `removed` is a moderator takedown.",
        ].join("\n"),
    },
    servers: [{ url: "/", description: "This service" }],
    security: [{ bearerAuth: [] }],
    tags: [{ name: "Listings" }],
    paths: {
        "/api/v1/listings": {
            get: {
                tags: ["Listings"],
                summary: "Browse the marketplace, or one student's listings",
                operationId: "listListings",
                parameters: [
                    { name: "seller", in: "query", schema: { type: "string" }, description: "A user id. Your own => every status but deleted, newest change first; someone else's => active, reserved and sold. Without it => active listings, newest first" },
                    { name: "q", in: "query", schema: { type: "string" }, description: "Keywords, matched against title, ISBN and description (best match first)" },
                    { name: "category", in: "query", schema: { type: "string", enum: LISTING_CATEGORIES } },
                    { name: "program", in: "query", schema: { type: "string" }, description: "Program slug" },
                    { name: "course", in: "query", schema: { type: "string" }, description: "Course id" },
                    { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
                    { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 24 } },
                ],
                responses: {
                    200: response("A page of listings", {
                        type: "object",
                        required: ["success", "listings", "total", "page", "limit"],
                        properties: {
                            success: { type: "boolean", example: true },
                            listings: { type: "array", items: ref("Listing") },
                            total: { type: "integer", description: "Matches across every page" },
                            page: { type: "integer" },
                            limit: { type: "integer" },
                        },
                    }),
                    400: errorResponse("Bad seller id or category", "Unknown category."),
                    401: unauthorized,
                },
            },
            post: {
                tags: ["Listings"],
                summary: "Create a listing",
                operationId: "createListing",
                requestBody: body({ type: "object", required: ["title", "category", "condition", "priceCents"], properties: itemProperties }),
                responses: { 201: listingResponse("The new listing, active"), 400: invalid, 401: unauthorized },
            },
        },
        "/api/v1/listings/images": {
            post: {
                tags: ["Listings"],
                summary: "Upload a photo for a listing",
                operationId: "uploadListingImage",
                description:
                    "JPEG, PNG, WebP or GIF, checked by content, up to 5 MB. Send the returned `url` in a listing's `images`; a listing can only use photos its seller uploaded.",
                requestBody: {
                    required: true,
                    content: {
                        "multipart/form-data": {
                            schema: { type: "object", required: ["image"], properties: { image: { type: "string", format: "binary" } } },
                        },
                    },
                },
                responses: {
                    201: response("The stored photo", {
                        type: "object",
                        properties: {
                            success: { type: "boolean", example: true },
                            image: {
                                type: "object",
                                properties: {
                                    id: { type: "string" },
                                    url: { type: "string", example: "/api/v1/listings/images/6ade6ca08124134811d3d8b2" },
                                },
                            },
                        },
                    }),
                    400: errorResponse("No `image` file", "Attach a photo as the `image` field."),
                    401: unauthorized,
                    413: errorResponse("Over 5 MB", "Photos can be up to 5 MB."),
                    415: errorResponse("Not a supported photo", "Use a JPEG, PNG, WebP or GIF photo."),
                },
            },
        },
        "/api/v1/listings/images/{id}": {
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" }, description: "Photo id" }],
            get: {
                tags: ["Listings"],
                summary: "Get a listing photo",
                operationId: "getListingImage",
                description: "Only for signed-in students at the uploader's school.",
                responses: {
                    200: { description: "The image", content: { "image/*": { schema: { type: "string", format: "binary" } } } },
                    401: unauthorized,
                    404: errorResponse("No such photo at your school", "Photo not found."),
                },
            },
        },
        "/api/v1/listings/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Listings"],
                summary: "Get one listing",
                operationId: "getListing",
                description:
                    "A listing a moderator removed is only shown to its seller. The seller comes with their school `email` here (never in the list), so a student can contact them.",
                responses: { 200: listingResponse("The listing, with its seller"), 401: unauthorized, 404: notFound },
            },
            put: {
                tags: ["Listings"],
                summary: "Edit your listing",
                operationId: "updateListing",
                description: "Send only the fields that change. `\"\"` clears description or isbn.",
                requestBody: body({
                    type: "object",
                    properties: { ...itemProperties, status: { type: "string", enum: ["active", "reserved", "sold"] } },
                }),
                responses: {
                    200: listingResponse("The updated listing"),
                    400: invalid,
                    401: unauthorized,
                    403: notSeller,
                    404: notFound,
                    409: errorResponse("Sold or taken down, so it can't change", "This listing is sold, it can't be edited."),
                },
            },
            delete: {
                tags: ["Listings"],
                summary: "Delete your listing",
                operationId: "deleteListing",
                responses: {
                    200: response("Deleted", { allOf: [ref("Message")], example: { success: true, message: "Listing deleted." } }),
                    401: unauthorized,
                    403: notSeller,
                    404: notFound,
                },
            },
        },
    },
    components: {
        securitySchemes: {
            bearerAuth: { type: "http", scheme: "bearer", description: "The token from the account service's login or dev-login" },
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
                },
            },
            ValidationError: {
                allOf: [
                    ref("Error"),
                    {
                        type: "object",
                        required: ["errors"],
                        properties: {
                            errors: { type: "object", description: "A message for each invalid field", additionalProperties: { type: "string" } },
                        },
                    },
                ],
            },
            Listing: {
                type: "object",
                properties: {
                    _id: { type: "string" },
                    seller: {
                        description: "Populated on GET with the seller's public fields (plus their email on GET /{id}), an id otherwise",
                        oneOf: [
                            { type: "string" },
                            {
                                type: "object",
                                properties: {
                                    _id: { type: "string" },
                                    firstName: { type: "string" },
                                    lastName: { type: "string" },
                                    program: { type: "string" },
                                    rating: { type: "object", properties: { average: { type: "number" }, count: { type: "integer" } } },
                                    email: { type: "string", format: "email", description: "Only when getting one listing" },
                                },
                            },
                        ],
                    },
                    ...itemProperties,
                    school: { type: "string", example: "lakehead-university" },
                    status: { type: "string", enum: LISTING_STATUSES },
                    soldAt: { type: "string", format: "date-time" },
                    createdAt: { type: "string", format: "date-time" },
                    updatedAt: { type: "string", format: "date-time" },
                },
            },
        },
    },
};
