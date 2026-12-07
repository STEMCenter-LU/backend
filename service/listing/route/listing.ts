import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User, IUser } from "@common/model/user.ts";
import { Listing } from "@common/model/listing.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { authMiddleware } from "@common/auth.ts";
import { saveImage, ImageError } from "../services/imageStorage.ts";

export class ListingRouter extends ServiceRouter {
    private static readonly MAX_LISTINGS_PER_PAGE = 100;
    private static readonly DEFAULT_LISTINGS_PER_PAGE = 10;
    private static readonly MIN_LISTINGS_PER_PAGE = 1;

    constructor() {
        super("/api/v1/listing");

        this.router.get("/", this.getAllListings);
        this.router.get("/:id", this.getListingById);
        this.router.delete("/:id", authMiddleware, this.deleteListingById);
        this.router.post("/", authMiddleware, this.createListing);
        this.router.put("/:id", authMiddleware, this.updateListingById);

        this.router.post("/upload", authMiddleware, this.uploadImage);
    }
    private escapeRegex = (value: string) =>
            value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    private getAllListings = async (ctx: RouterContext<"/">) => {
        // get all listings from the database, will need to refactor this to support pagination and filtering in the future
        const params = ctx.request.url.searchParams;
        let limit: number;
        try {
            limit = parseInt(params.get("limit") || ListingRouter.DEFAULT_LISTINGS_PER_PAGE.toString()); 
            // limit the number of listings returned
            if (limit < ListingRouter.MIN_LISTINGS_PER_PAGE) {
                limit = ListingRouter.MIN_LISTINGS_PER_PAGE;
            }
            else if (limit > ListingRouter.MAX_LISTINGS_PER_PAGE) {
                limit = ListingRouter.MAX_LISTINGS_PER_PAGE;
            }
        } catch (error) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid limit parameter");
        }
        // const page = parseInt(params.get("page") || "1"); scaffold for pagination, not implemented yet
        // const skip = (page - 1) * limit; scaffold for pagination, not implemented yet
        const filters: Record<string, any>[] = [];

        const search = this.escapeRegex(params.get("q") || ""); // escape the search term
        if (search) {
            filters.push({$or: [  // match title desctiption or tags with search term, case insensitive
                { title: { $regex: search, $options: "i" } },
                { descriptionText: { $regex: search, $options: "i" } },
                { tags: { $regex: search, $options: "i" } }
            ]})
        }

        // since school / program is a field of the owner of a listing, we get a list of matching owners to check against the listing owners
        const school = this.escapeRegex(params.get("school") || "");
        const program = this.escapeRegex(params.get("program") || "");

        if (school || program)
        {
            const OwnerQueries: Record<string, any> = {};

            if (school) {
                if (!isValidObjectId(school)) {
                    return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid school id");
                }
                OwnerQueries.school = school;
            }
            if (program) {
                if (!isValidObjectId(program)) {
                    return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid program id");
                }
                OwnerQueries.program = program;
            }
            
            const ValidOwnerIds = await User.find(OwnerQueries).distinct("_id");
            filters.push({ Owner: { $in: ValidOwnerIds } });
        }

        

        const query = filters.length ? { $and: filters } : {};

        const listings = await Listing.find(query).populate("Owner", "firstName lastName school program rating").sort({ createdAt: -1 }).limit(limit); // .skip(skip); scaffold for pagination, not implemented yet

        ctx.response.status = 200;
        ctx.response.body = listings.map(listing => listing.toJSON());
    }

    private getListingById = async (ctx: RouterContext<"/:id">) => {
        // get the listing ID from the request parameters
        const listingId = ctx.params.id;
        if (!isValidObjectId(listingId)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid listing ID");
        }
        const listing = await Listing.findById(listingId).populate("Owner", "firstName lastName school program rating");
        if (!listing) return ServiceError.COMMON.NOT_FOUND.send(ctx);

        ctx.response.status = 200;
        ctx.response.body = listing.toJSON();
    };

    private uploadImage = async (ctx: RouterContext<"/upload">) => {
        const body = ctx.request.body;
        if (body.type() !== "form-data") {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Expected multipart/form-data");
        }
        const form = await body.formData();
        const image = form.get("image");
        if (!(image instanceof File)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing image");
        }
        try {
            const imageUrl = await saveImage(image); // from services/imageStorage.ts
            ctx.response.status = 201;
            ctx.response.body = { imageUrl };
        } catch (e) {
            if (e instanceof ImageError) return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, e.message);
            return ServiceError.COMMON.SERVER_ERROR.send(ctx, "Failed to upload image");
        }
    }

    private createListing = async (ctx: RouterContext<"/">) => {
        // get all of the listing data from the request body
        const title = await this.getBodyValue(ctx, "title");
        const descriptionText = await this.getBodyValue(ctx, "descriptionText");
        const imageUrl = await this.getBodyValue(ctx, "imageUrl");
        const price = await this.getBodyValue(ctx, "price");
        const quantity = await this.getBodyValue(ctx, "quantity");
        const tags = await this.getBodyValue(ctx, "tags");
        
        if (!descriptionText || !price || !title || !imageUrl) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Missing required fields");
        }

        const user: IUser = ctx.state.user!;
        try {
            const newListing = new Listing({
                title,
                descriptionText,
                imageUrl,
                price,
                quantity,
                Owner: user,
                tags,
            });
            await newListing.save();
            await newListing.populate("Owner", "firstName lastName school program rating");
            ctx.response.status = 201;
            ctx.response.body = { message: "Listing created successfully", listing: newListing.toJSON() };
        } catch (err) {
            return ServiceError.COMMON.SERVER_ERROR.send(ctx, "Failed to create listing");
        }
    }

    private deleteListingById = async (ctx: RouterContext<"/:id">) => {
        // get current listing ID from the request parameters
        const listingId = ctx.params.id;
        if (!isValidObjectId(listingId)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid listing ID");
        }
        // get the user from the request state (set by the auth middleware)
        const user: IUser = ctx.state.user!;
        if (!user) {
            return ServiceError.COMMON.UNAUTHORIZED.send(ctx, "User not authenticated");
        }
        
        const listing = await Listing.findById(listingId);
        if (!listing) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx, "Listing not found");
        }

        // if the user is not the owner of the listing, return an error
        if (listing.Owner.toString() !== user._id?.toString() && !user.roles.includes("admin")) {
            return ServiceError.COMMON.FORBIDDEN.send(ctx, "User not authorized to delete this listing");
        }

        // delete the listing
        try {
            await listing.deleteOne();
            ctx.response.status = 200;
            ctx.response.body = { message: "Listing deleted successfully" };
        } catch (err) {
            return ServiceError.COMMON.SERVER_ERROR.send(ctx, "Failed to delete listing");
        }

        ctx.response.status = 200;
        ctx.response.body = { message: "Listing deleted successfully" };
    }

    private updateListingById = async (ctx: RouterContext<"/:id">) => 
    {
        // very similar to deleteListingById, but instead of deleting the listing, we update it
        // check submitted fields
        const title = await this.getBodyValue(ctx, "title");
        const descriptionText = await this.getBodyValue(ctx, "descriptionText");
        const imageUrl = await this.getBodyValue(ctx, "imageUrl");
        const price = await this.getBodyValue(ctx, "price");
        const quantity = await this.getBodyValue(ctx, "quantity");
        const tags = await this.getBodyValue(ctx, "tags");

        // get current listing ID from the request parameters
        const listingId = ctx.params.id;
        if (!isValidObjectId(listingId)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid listing ID");
        }
        // get the user from the request state (set by the auth middleware)
        const user: IUser = ctx.state.user!;
        if (!user) {
            return ServiceError.COMMON.UNAUTHORIZED.send(ctx, "User not authenticated");
        }
        
        const listing = await Listing.findById(listingId);
        if (!listing) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx, "Listing not found");
        }

        // if the user is not the owner of the listing, return an error
        if (listing.Owner.toString() !== user._id?.toString() && !user.roles.includes("admin")) {
            return ServiceError.COMMON.FORBIDDEN.send(ctx, "User not authorized to delete this listing");
        }

        // update the listing
        if (title) listing.title = title;
        if (descriptionText) listing.descriptionText = descriptionText;
        if (imageUrl) listing.imageUrl = imageUrl;
        if (price) listing.price = price;
        if (quantity) listing.quantity = quantity;
        if (tags) listing.tags = tags;
        
        try {
            await listing.save();
            ctx.response.status = 200;
            // populate the Owner field before sending the response
            await listing.populate("Owner", "firstName lastName school program rating");
            ctx.response.body = listing.toJSON();
        } catch (err) {
            return ServiceError.COMMON.SERVER_ERROR.send(ctx, "Failed to update listing");
        }

        ctx.response.status = 200;
        ctx.response.body = listing.toJSON();
    }

}