import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User, IUser } from "@common/model/user.ts";
import { Listing, IListing } from "@common/model/listing.ts";
import { Rating, IRating } from "@common/model/rating.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { authMiddleware, roleMiddleware } from "@common/auth.ts";

export class RatingRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/rating");
        this.router.post("/", authMiddleware, this.createRating);
        this.router.put("/:id", authMiddleware, this.updateRating);
        this.router.delete("/:id", authMiddleware, this.deleteRating);
        
        this.router.get("/:id", this.getRatingById);
        this.router.get("/listing/:id", this.getRatingsForListing);
        this.router.get("/user/:id", this.getRatingsForUser);
        this.router.get("/listing/:id/average", this.getAverageRatingForListing);
        this.router.get("/user/:id/average", this.getAverageRatingForUser);
    }

    private createRating = async (ctx: RouterContext<"/">) => {
        const userId = ctx.state.user._id;
        
        const listingId = await this.getBodyValue(ctx, "listingId");
        const rating = await this.getBodyValue(ctx, "rating");
        const comment = await this.getBodyValue(ctx, "comment");

        const newRating = new Rating({
            rating,
            comment,
            Owner: userId,
            Listing: listingId
        });

        // check if the user has already rated this listing
        const existingRating = await Rating.findOne({ Owner: userId, Listing: listingId });
        if (existingRating) {
            return ServiceError.COMMON.CONFLICT.send(ctx, "User has already rated this listing");
        }

        await newRating.save();

        ctx.response.status = 201;
        ctx.response.body = newRating.toJSON();
    }

    private updateRating = async (ctx: RouterContext<"/:id">) => {
        const ratingId = ctx.params.id;

        const rating = await Rating.findById(ratingId);
        if (!rating) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx, "Rating not found");
        }
        
        const ratingValue = await this.getBodyValue(ctx, "rating");
        const comment = await this.getBodyValue(ctx, "comment");
        
        if (ratingValue) {
            rating.rating = ratingValue;
        }
        if (comment) {
            rating.comment = comment;
        }

        await rating.save();

        ctx.response.status = 200;
        ctx.response.body = rating.toJSON();
    }

    private deleteRating = async (ctx: RouterContext<"/:id">) => {
        const ratingId = ctx.params.id;
        const rating = await Rating.findById(ratingId);
        if (!rating) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx, "Rating not found");
        }
        rating.remove();

        ctx.response.status = 200;
        ctx.response.body = { message: "Rating deleted successfully" };
    }

    private getRatingById = async (ctx: RouterContext<"/:id">) => {
        const ratingId = ctx.params.id;
        const rating = await Rating.findById(ratingId).populate("Owner", "firstName lastName").populate("Listing", "title");
        if (!rating) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx, "Rating not found");
        }
        ctx.response.status = 200;
        ctx.response.body = rating.toJSON();
    }
    
    private getRatingsForListing = async (ctx: RouterContext<"/listing/:id">) => {
        const listingId = ctx.params.id;
        const ratings = await Rating.find({ Listing: listingId }).populate("Owner", "firstName lastName");
        ctx.response.status = 200;
        ctx.response.body = ratings.map(r => r.toJSON());
    }

    private getRatingsForUser = async (ctx: RouterContext<"/user/:id">) => {
        const userId = ctx.params.id;
        const ratings = await Rating.find({ Owner: userId }).populate("Listing", "title");
        ctx.response.status = 200;
        ctx.response.body = ratings.map(r => r.toJSON());
    }

    private getAverageRatingForListing = async (ctx: RouterContext<"/listing/:id/average">) => {
        const listingId = ctx.params.id;
        const ratings = await Rating.find({ Listing: listingId });
        // calculate averg rating with a reduce function
        const average = ratings.reduce((accumulator, r) => accumulator + r.rating, 0) / ratings.length || 0;
        ctx.response.status = 200;
        ctx.response.body = { average };
    }

    private getAverageRatingForUser = async (ctx: RouterContext<"/user/:id/average">) => {
        const userId = ctx.params.id;
        const ratings = await Rating.find({ Owner: userId });
        // calculate averg rating with a reduce function
        const average = ratings.reduce((accumulator, r) => accumulator + r.rating, 0) / ratings.length || 0;
        ctx.response.status = 200;
        ctx.response.body = { average };
    }
}