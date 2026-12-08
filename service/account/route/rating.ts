import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { User, IUser, notifyUser } from "@common/model/user.ts";
import { Listing, IListing } from "@common/model/listing.ts";
import { Rating, IRating } from "@common/model/rating.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { authMiddleware, roleMiddleware } from "@common/auth.ts";
import { Types, HydratedDocument } from "mongoose";

export class RatingRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/rating");
        this.router.post("/", authMiddleware, this.createRating);
        this.router.put("/:id", authMiddleware, this.updateRating);
        this.router.delete("/:id", authMiddleware, this.deleteRating);
        
        this.router.get("/:id", this.getRatingById);
        this.router.get("/user/:id", this.getRatingsForUser);
        this.router.get("/user/:id/average", this.getAverageRatingForUser);
    }

    private createRating = async (ctx: RouterContext<"/">) => {
        const userId = ctx.state.user._id;

        const reviewee = await this.getBodyValue(ctx, "reviewee");
        
        const rating = await this.getBodyValue(ctx, "rating");
        const comment = await this.getBodyValue(ctx, "comment");

        const newRating = new Rating({
            rating,
            comment,
            Reviewer: userId,
            Reviewee: reviewee
        });

        // check if the user has already rated this listing
        const existingRating = await Rating.findOne({ Reviewer: userId, Reviewee: reviewee });
        if (existingRating) {
            return ServiceError.COMMON.FORBIDDEN.send(ctx);
        }
        // ensure the user exists
        const targetUser = await User.findById(reviewee);
        if (!targetUser) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx);
        }

        await newRating.save();
        
        notifyUser(targetUser.email, "New rating received", `You have received a new rating from ${ctx.state.user.firstName} ${ctx.state.user.lastName}.`);

        ctx.response.status = 201;
        ctx.response.body = newRating.toJSON();
    }

    private updateRating = async (ctx: RouterContext<"/:id">) => {
        const ratingId = ctx.params.id;

        const rating = await Rating.findById(ratingId);
        if (!rating) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx);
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
            return ServiceError.COMMON.NOT_FOUND.send(ctx);
        }
        await rating.deleteOne();

        ctx.response.status = 200;
        ctx.response.body = { message: "Rating deleted successfully" };
    }

    private getRatingById = async (ctx: RouterContext<"/:id">) => {
        const ratingId = ctx.params.id;
        const rating = await Rating.findById(ratingId).populate("Reviewer", "firstName lastName").populate("Reviewee", "firstName lastName");
        if (!rating) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx);
        }
        ctx.response.status = 200;
        ctx.response.body = rating.toJSON();
    }
    
    private getRatingsForUser = async (ctx: RouterContext<"/user/:id">) => {
        const userId = ctx.params.id;
        if (!isValidObjectId(userId)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid user ID");
        }
        const ratings = await Rating.find({ Reviewee: new Types.ObjectId(userId) }).populate("Reviewer", "firstName lastName").populate("Reviewee", "firstName lastName");;
        ctx.response.status = 200;
        ctx.response.body = ratings.map(r => r.toJSON());
    }

    private getAverageRatingForUser = async (ctx: RouterContext<"/user/:id/average">) => {
        const userId = ctx.params.id;
        const ratings = await Rating.find<HydratedDocument<IRating>>({ Reviewee: new Types.ObjectId(userId) });
        // calculate average rating with a reduce function
        const average = ratings.reduce((accumulator, r) => accumulator + r.rating, 0) / ratings.length || 0;
        ctx.response.status = 200;
        ctx.response.body = { average };
    }
}