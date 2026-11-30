import { Service } from "@common/service.ts";
import mongoose from "mongoose";
import { User } from "@common/model/user.ts";
import { School } from "@common/model/school.ts";
import bcrypt from "bcryptjs";
import { AccountRouter } from "@service/account/route/account.ts";
import { AuthRouter } from "@service/account/route/auth.ts";
import { RatingRouter } from "@service/account/route/rating.ts";
import { ReportRouter } from "@service/account/route/report.ts";

const service = new Service("Account", Deno.env.get("MONGO_CONNECTION"));

service.register(new AuthRouter());
service.register(new AccountRouter());
service.register(new RatingRouter());
service.register(new ReportRouter());

// Default User
mongoose.connection.on("connected", async () => {
    if (await User.countDocuments() === 0) {
        console.log("No users found in the database. Creating default admin user");

        const hash = await bcrypt.hash(Deno.env.get("DEFAULT_ADMIN_PASSWORD")!, 10);

        await User.create({
            email: Deno.env.get("DEFAULT_ADMIN_EMAIL")!,
            passwordHash: hash,
            firstName: "Admin",
            lastName: "User",
            roles: ["admin"],
            emailVerified: true
        });

        console.log(`Default admin user created with email: ${Deno.env.get("DEFAULT_ADMIN_EMAIL")}`);
    }

    // TODO: if we ever expand further then lakehead, this is planned for future dynamic systems
    if (await School.countDocuments() === 0) {
        console.log("No schools found in the database. Creating default school: Lakehead University");
        await School.create({
            name: "Lakehead University",
            shortName: "LU",
            emailDomains: ["lakeheadu.ca"],
            city: "Thunder Bay", // main campus but barrie on top
            province: "Ontario",
            country: "Canada",
            website: "https://www.lakeheadu.ca/",
        });
    }
});

service.serve();