import { Application, Context, Router, send, isHttpError } from "@oak/oak";
import mongoose from 'mongoose';
import { ServiceError } from "@common/error.ts";
import { Program } from "@common/model/program.ts";
import { School } from "@common/model/school.ts";
import { User } from "@common/model/user.ts";
import { Listing } from "@common/model/listing.ts";

// TODO: better logging
export class Service {
    readonly name: string;
    readonly app: Application;
    readonly startTime: number = Date.now();

    routers: Router[] = [];

    private readonly connectionString?: string;

    constructor(name: string, connectionString?: string) {
        this.name = name;
        this.app = new Application();
        this.app.proxy = Deno.env.get("TRUST_PROXY") === "true"; // trust forwarded-for header
        this.connectionString = connectionString;

        // TODO set this via env
        this.app.use(async (ctx, next) => {
            ctx.response.headers.set("Access-Control-Allow-Origin", "*");
            ctx.response.headers.set("Access-Control-Allow-Headers", "*");
            ctx.response.headers.set("Access-Control-Allow-Methods", "*");
            await next();
        });

        this.app.use(async (ctx, next) => {
            ctx.state.service = this.name;

            if (Deno.env.get("LOG_REQUESTS") === "true") {
                console.log(`${ctx.request.method} ${ctx.request.url.pathname}`);
            }

            // Error handling
            try {
                await next()
            } catch (err) {
                // TODO better error handling
                console.error(err);
                ctx.response.status = 500;
                ctx.response.body = { error: "Internal Server Error" };
            }
        })

        this.app.use(async (ctx, next) => {
            if (!ctx.request.url.pathname.startsWith("/uploads/")) {
                return next();
                }
                try {
                    await send(ctx, ctx.request.url.pathname.replace("/uploads/", ""), {
                        root: "./uploads",
                    });
                } catch (err) {
                    const notFound =
                        err instanceof Deno.errors.NotFound ||
                        (isHttpError(err) && err.status === 404);
                    if (!notFound) throw err; // real errors still get logged
                    ctx.response.status = 404;
                    ctx.response.body = "Not found";
                }
        });
        }

    // takes multiple as args register(x, x, x, x)
    register(...routers: ServiceRouter[]): this {
        for (const r of routers) this.routers.push(r.router);
        return this;
    }

    async serve(portKey: string = "PORT") {
        if (this.connectionString) {
            await mongoose.connect(this.connectionString).then(() => console.log(`Connected to MongoDB.`)).catch(err => console.error(`Failed to connect to MongoDB: ${err}`));
        }

        await Program.init();
        await School.init();
        await User.init();
        await Listing.init();

        for (const router of this.routers) {
            this.app.use(router.routes());
            this.app.use(router.allowedMethods());
        }

        if (portKey != "UNIT_TEST") {
            const port = Deno.env.get(portKey);
            if (!port) throw new Error(`Port not found for key: ${portKey}`);
            console.log(`${this.name} service listening on port ${port}`);
            await this.app.listen({ port: +port })
            console.log(`${this.name} service stopped`);
        }
    }
}

export abstract class ServiceRouter {
    readonly router: Router;

    constructor(path: string) {
        this.router = new Router({ prefix: path });
    }

    public async getBodyValue(ctx: Context, key: string): Promise<any> {
        try {
            const body = ctx.state._parsedBody || await ctx.request.body.json();
            ctx.state._parsedBody = body; // no point in reparsing
            return body[key];
        } catch (_error) {
            return ServiceError.COMMON.MALFORMED_REQUEST.send(ctx, "Invalid request body");
        }
    }
}