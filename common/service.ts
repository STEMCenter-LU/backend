import { Application, Router } from "@oak/oak";
import mongoose from 'mongoose';

// TODO: better logging
export class Service {
    readonly name: string;
    readonly app: Application;
    readonly startTime: number = Date.now();

    routers: Router[] = [];

    constructor(name: string, connectionString?: string) {
        this.name = name;
        this.app = new Application();
        this.app.proxy = Deno.env.get("TRUST_PROXY") === "true"; // trust forwarded-for header

        if (connectionString) {
            mongoose.connect(connectionString).then(() => console.log(`Connected to MongoDB.`)).catch(err => console.error(`Failed to connect to MongoDB: ${err}`));
        }

        // TODO set this via env
        this.app.use(async (ctx, next) => {
            ctx.response.headers.set("Access-Control-Allow-Origin", "*");
            ctx.response.headers.set("Access-Control-Allow-Headers", "*");
            ctx.response.headers.set("Access-Control-Allow-Methods", "*");
            await next();
        });

        this.app.use(async (ctx, next) => {
            ctx.state.service = this.name;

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
    }

    createRouter(path: string): Router {
        const router = new Router({ prefix: path });
        this.routers.push(router);
        return router;
    }

    async serve(portKey: string = "PORT") {
        for (const router of this.routers) {
            this.app.use(router.routes());
            this.app.use(router.allowedMethods());
        }

        const port = Deno.env.get(portKey);
        if (!port) throw new Error(`Port not found for key: ${portKey}`);
        console.log(`${this.name} service listening on port ${port}`);
        await this.app.listen({ port: +port })
        console.log(`${this.name} service stopped`);
    }
}

export class ServiceRouter {
    readonly service: Service;
    readonly router: Router;

    constructor(service: Service, path: string) {
        this.service = service;
        this.router = service.createRouter(path);
    }
}