import type { Context as OakContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { type Service, ServiceRouter } from "@common/service.ts";
import { requireAuth } from "@common/auth.ts";
import { IMAGE_URL, notOwnImages } from "@service/listing/routes/images.ts";
import { cleanText, fail, readJson, validationErrors } from "@common/http.ts";
import {
    Listing,
    LISTING_CATEGORIES,
    LISTING_CONDITIONS,
    LISTING_MAX_IMAGES,
    type ListingCategory,
    type ListingCondition,
} from "@common/model/listing.ts";

const PAGE_DEFAULT = 24;
const PAGE_MAX = 100;
// the most a student can ask, in cents ($10,000), same as the schema
const PRICE_MAX = 1_000_000;
// what the marketplace shows of each seller, never their email
const SELLER_FIELDS = "firstName lastName program rating";
// a single listing adds the seller's email, so a student can contact them
const SELLER_CONTACT_FIELDS = `${SELLER_FIELDS} email`;
// someone else's listings on their profile (US-12)
const PUBLIC_STATUSES = ["active", "reserved", "sold"];
// sold is final, deleted goes through DELETE, removed is for moderators
const SELLER_STATUSES = ["active", "reserved", "sold"];

const NOT_FOUND = "Listing not found.";

// /api/v1/listings -- a listing is only ever seen by students at its school
export class ListingRouter extends ServiceRouter {
    constructor(service: Service) {
        super(service, "/api/v1/listings");

        // the marketplace, or ?seller=<userId> for one student's listings
        // filters: q (US-05), category, program, course (US-07); paged by page and limit
        this.router.get("/", requireAuth, async (ctx) => {
            const user = ctx.state.user;
            const params = ctx.request.url.searchParams;
            const filter: Record<string, unknown> = { school: user.school };

            const seller = params.get("seller");
            if (seller) {
                if (!isValidObjectId(seller)) return fail(ctx, 400, "Unknown seller.");
                filter.seller = seller;
                filter.status = user._id.equals(seller) ? { $ne: "deleted" } : { $in: PUBLIC_STATUSES };
            } else {
                filter.status = "active";
            }

            const category = params.get("category");
            if (category) {
                if (!LISTING_CATEGORIES.includes(category as ListingCategory)) return fail(ctx, 400, "Unknown category.");
                filter.category = category;
            }
            if (params.get("program")) filter.programs = params.get("program");
            if (params.get("course")) filter.courses = params.get("course");
            const q = cleanText(params.get("q")).slice(0, 100);
            if (q) filter.$text = { $search: q };

            const limit = Math.min(Math.max(Number.parseInt(params.get("limit") ?? "") || PAGE_DEFAULT, 1), PAGE_MAX);
            const page = Math.max(Number.parseInt(params.get("page") ?? "") || 1, 1);
            const sort: Record<string, 1 | -1 | { $meta: "textScore" }> = q
                ? { score: { $meta: "textScore" } }
                : seller ? { updatedAt: -1 } : { createdAt: -1 };

            const [listings, total] = await Promise.all([
                Listing.find(filter, q ? { score: { $meta: "textScore" } } : {})
                    .sort(sort)
                    .skip((page - 1) * limit)
                    .limit(limit)
                    .populate("seller", SELLER_FIELDS),
                Listing.countDocuments(filter),
            ]);
            ctx.response.body = { success: true, listings, total, page, limit };
        });

        this.router.get("/:id", requireAuth, async (ctx) => {
            const listing = await findListing(ctx.params.id, ctx.state.user);
            // taken down => only its seller still sees it, with the moderator's reason
            if (!listing || (listing.status === "removed" && !isSeller(listing, ctx.state.user))) {
                return fail(ctx, 404, NOT_FOUND);
            }
            await listing.populate("seller", SELLER_CONTACT_FIELDS);
            ctx.response.body = { success: true, listing };
        });

        // body: { title, category, condition, priceCents, description?, isbn?, images?, programs?, courses? }
        // seller and school come from the session
        this.router.post("/", requireAuth, async (ctx) => {
            const user = ctx.state.user;
            const { fields, errors } = checkListing(await readJson(ctx), false);
            if (!errors.images && fields.images && (await notOwnImages(fields.images.map((i: { url: string }) => i.url), user._id)).length) {
                errors.images = "A listing can only use photos you uploaded.";
            }
            if (Object.keys(errors).length) return fail(ctx, 400, Object.values(errors)[0], { errors });

            try {
                const listing = await Listing.create({ ...fields, seller: user._id, school: user.school });
                ctx.response.status = 201;
                ctx.response.body = { success: true, listing };
            } catch (err) {
                if (!answerInvalid(ctx, err)) throw err;
            }
        });

        // seller only, any of POST's fields plus status
        this.router.put("/:id", requireAuth, async (ctx) => {
            const listing = await ownListing(ctx);
            if (!listing) return;
            if (listing.status === "removed") return fail(ctx, 409, "A moderator took this listing down, it can't be edited.");
            if (listing.status === "sold") return fail(ctx, 409, "This listing is sold, it can't be edited.");

            const body = await readJson(ctx);
            const { fields, errors } = checkListing(body, true);
            if (body && "status" in body) {
                if (SELLER_STATUSES.includes(body.status)) fields.status = body.status;
                else errors.status = `Status must be one of: ${SELLER_STATUSES.join(", ")}.`;
            }
            if (!errors.images && fields.images && (await notOwnImages(fields.images.map((i: { url: string }) => i.url), ctx.state.user._id)).length) {
                errors.images = "A listing can only use photos you uploaded.";
            }
            if (Object.keys(errors).length) return fail(ctx, 400, Object.values(errors)[0], { errors });

            // "" clears an optional field
            for (const key of ["description", "isbn"]) {
                if (fields[key] === "") {
                    listing.set(key, undefined);
                    delete fields[key];
                }
            }
            listing.set(fields);
            if (fields.status === "sold") listing.soldAt = new Date();

            try {
                await listing.save();
                ctx.response.body = { success: true, listing };
            } catch (err) {
                if (!answerInvalid(ctx, err)) throw err;
            }
        });

        // kept as deleted for the seller's history (US-04, US-12)
        this.router.delete("/:id", requireAuth, async (ctx) => {
            const listing = await ownListing(ctx);
            if (!listing) return;
            listing.status = "deleted";
            listing.deletedAt = new Date();
            await listing.save();
            ctx.response.body = { success: true, message: "Listing deleted." };
        });
    }
}

// a listing at the student's school that hasn't been deleted, or null
// deno-lint-ignore no-explicit-any
async function findListing(id: string, user: any) {
    if (!isValidObjectId(id)) return null;
    return await Listing.findOne({ _id: id, school: user.school, status: { $ne: "deleted" } });
}

// the listing if it's the user's, otherwise sends 404/403 and returns null (US-04)
async function ownListing(ctx: OakContext & { params: { id: string } }) {
    const listing = await findListing(ctx.params.id, ctx.state.user);
    if (!listing) {
        fail(ctx, 404, NOT_FOUND);
        return null;
    }
    if (!isSeller(listing, ctx.state.user)) {
        fail(ctx, 403, "Only the seller can change this listing.");
        return null;
    }
    return listing;
}

// deno-lint-ignore no-explicit-any
function isSeller(listing: any, user: any): boolean {
    return user._id.equals(listing.seller._id ?? listing.seller);
}

// deno-lint-ignore no-explicit-any
function answerInvalid(ctx: OakContext, err: any): boolean {
    const errors = validationErrors(err);
    if (!errors) return false;
    fail(ctx, 400, Object.values(errors)[0], { errors });
    return true;
}

// body => { fields, errors }, partial => only the fields sent (an edit)
// deno-lint-ignore no-explicit-any
export function checkListing(body: any, partial: boolean) {
    // deno-lint-ignore no-explicit-any
    const fields: Record<string, any> = {};
    const errors: Record<string, string> = {};
    if (!body || typeof body !== "object") {
        if (!partial) errors.body = "Send the listing as JSON.";
        return { fields, errors };
    }
    const has = (key: string) => key in body && body[key] !== undefined;

    if (has("title") || !partial) {
        fields.title = cleanText(body.title);
        if (fields.title.length < 3 || fields.title.length > 100) errors.title = "Give it a title of 3 to 100 characters.";
    }
    if (has("description")) {
        fields.description = cleanText(body.description);
        if (fields.description.length > 2000) errors.description = "Keep the description to 2000 characters.";
    }
    if (has("category") || !partial) {
        fields.category = body.category;
        if (!LISTING_CATEGORIES.includes(body.category as ListingCategory)) errors.category = "Choose a category.";
    }
    if (has("condition") || !partial) {
        fields.condition = body.condition;
        if (!LISTING_CONDITIONS.includes(body.condition as ListingCondition)) errors.condition = "Choose a condition.";
    }
    if (has("priceCents") || !partial) {
        fields.priceCents = body.priceCents;
        if (!Number.isInteger(body.priceCents) || body.priceCents < 0 || body.priceCents > PRICE_MAX) {
            errors.priceCents = "Price must be whole cents from 0 (free) to 1000000 ($10,000).";
        }
    }
    if (has("isbn")) {
        fields.isbn = typeof body.isbn === "string" ? body.isbn.replace(/[\s-]/g, "").toUpperCase() : "";
        if (fields.isbn && !validIsbn(fields.isbn)) errors.isbn = "That isn't a valid ISBN-10 or ISBN-13.";
    }
    if (has("images")) {
        const images = Array.isArray(body.images) ? body.images : null;
        if (!images || images.length > LISTING_MAX_IMAGES) {
            errors.images = `Send up to ${LISTING_MAX_IMAGES} images.`;
        } else {
            fields.images = images.map((image: { url?: unknown; alt?: unknown }) => ({
                url: typeof image?.url === "string" ? image.url.trim() : "",
                alt: cleanText(image?.alt).slice(0, 200),
            }));
            if (fields.images.some((image: { url: string }) => !IMAGE_URL.test(image.url) && !/^https?:\/\/\S+$/.test(image.url))) {
                errors.images = "Each image needs an uploaded photo or an http(s) URL.";
            }
        }
    }
    for (const key of ["programs", "courses"]) {
        if (!has(key)) continue;
        const ids = Array.isArray(body[key]) ? body[key] : null;
        // slugs like "computer-science-hbsc" and "lakehead-university:comp-3415"
        if (!ids || ids.length > 20 || ids.some((id: unknown) => typeof id !== "string" || !/^[a-z0-9:-]{1,100}$/.test(id))) {
            errors[key] = `Send ${key} as a list of up to 20 ids.`;
        } else {
            fields[key] = [...new Set(ids)];
        }
    }

    return { fields, errors };
}

// check digit included: ISBN-10 weights 10..1 (X = 10), ISBN-13 weights 1,3,1,3…
function validIsbn(isbn: string): boolean {
    if (/^\d{9}[\dX]$/.test(isbn)) {
        const sum = [...isbn].reduce((total, c, i) => total + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
        return sum % 11 === 0;
    }
    if (/^\d{13}$/.test(isbn)) {
        const sum = [...isbn].reduce((total, c, i) => total + Number(c) * (i % 2 ? 3 : 1), 0);
        return sum % 10 === 0;
    }
    return false;
}
