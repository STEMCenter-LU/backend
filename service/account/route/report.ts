import { ServiceRouter } from "@common/service.ts";
import { ServiceError } from "@common/error.ts";
import { Listing } from "@common/model/listing.ts";
import { Message } from "@common/model/message.ts";
import { Report } from "@common/model/report.ts";
import { RouterContext } from "@oak/oak";
import { isValidObjectId } from "mongoose";
import { authMiddleware, roleMiddleware } from "@common/auth.ts";
import { IUser, notifyUser } from "@common/model/user.ts";

export class ReportRouter extends ServiceRouter {
    constructor() {
        super("/api/v1/report");
        this.router.post("/", authMiddleware, this.createReport);
        this.router.get("/", authMiddleware, roleMiddleware(["moderator", "admin"]), this.getReports);
        this.router.patch("/:id", authMiddleware, roleMiddleware(["moderator", "admin"]), this.resolveReport);
    }

    private createReport = async (ctx: RouterContext<"/">) => {
        const userId = ctx.state.user._id;

        const type = await this.getBodyValue(ctx, "type");
        const targetId = await this.getBodyValue(ctx, "targetId");
        const reason = await this.getBodyValue(ctx, "reason");
        const details = await this.getBodyValue(ctx, "details");

        if (!["listing", "message"].includes(type) || !reason || !isValidObjectId(targetId)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "type, reason and a valid targetId are required");
        }

        // ensure the reported listing or message exists
        const target = type === "listing" ? await Listing.findById(targetId) : await Message.findById(targetId);
        if (!target) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx);
        }

        const newReport = new Report({
            type,
            targetModel: type === "listing" ? "Listing" : "Message",
            target: targetId,
            targetId,
            reason,
            details,
            Reporter: userId
        });
        await newReport.save();

        ctx.response.status = 201;
        ctx.response.body = newReport.toJSON();
    }

    private getReports = async (ctx: RouterContext<"/">) => {
        const status = ctx.request.url.searchParams.get("status") || "open";

        // resolved means dismissed or removed
        const filter = status === "resolved" ? { status: { $in: ["dismissed", "removed"] } } : { status };
        const sort = status === "open" ? { createdAt: -1 } : { updatedAt: -1 };

        // the author path only exists on messages and Owner only on listings, so strictPopulate is off
        const reports = await Report.find(filter as any)
            .sort(sort as any)
            .limit(50)
            .populate("Reporter", "firstName lastName")
            .populate("ResolvedBy", "firstName lastName")
            .populate({
                path: "target",
                populate: { path: "author Owner", select: "firstName lastName", strictPopulate: false },
            });

        ctx.response.status = 200;
        ctx.response.body = reports.map(r => r.toJSON());
    }

    private resolveReport = async (ctx: RouterContext<"/:id">) => {
        if (!isValidObjectId(ctx.params.id)) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid report ID");
        }

        const action = await this.getBodyValue(ctx, "action");
        if (action !== "dismiss" && action !== "remove") {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "action must be dismiss or remove");
        }

        const report = await Report.findById(ctx.params.id).populate<{ Reporter: IUser }>("Reporter", "firstName lastName email");
        if (!report) {
            return ServiceError.COMMON.NOT_FOUND.send(ctx);
        }

        // removing deletes the reported content (if it still exists)
        if (action === "remove") {
            if (report.type === "listing") {
                await Listing.findByIdAndDelete(report.targetId);
            } else {
                await Message.findByIdAndDelete(report.targetId);
            }
        }

        // close every open report on the same content
        const result = await Report.updateMany(
            { type: report.type, targetId: report.targetId, status: "open" },
            { status: action === "remove" ? "removed" : "dismissed", ResolvedBy: ctx.state.user._id },
        );
        
        notifyUser(report.Reporter.email, "Your report has been resolved", `Your report on ${report.type} with ID ${report.targetId} has been resolved.`);

        ctx.response.status = 200;
        ctx.response.body = { updated: result.modifiedCount };
    }
}
