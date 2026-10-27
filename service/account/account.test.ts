import { assertEquals, assertExists } from "@std/assert";
import { testing } from "@oak/oak";
import { Service } from "@common/service.ts";
import { AuthRouter } from "@service/account/route/auth.ts";
import { AccountRouter } from "@service/account/route/account.ts";
import { createTestClient, objectToReadableStream } from "@common/test.ts";

// Mock Account Service
const { service, client } = await createTestClient("Account", new AuthRouter(), new AccountRouter());

Deno.test("Account Login", async () => {
    const { status, body } = await client.post("/api/v1/account/auth/login", {
        email: Deno.env.get("DEFAULT_ADMIN_EMAIL")!,
        password: Deno.env.get("DEFAULT_ADMIN_PASSWORD")!,
    });
    assertEquals(status, 200);
    assertEquals(body.message, "Login successful!");
    assertExists(body.token);
});