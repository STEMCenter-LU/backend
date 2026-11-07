import { assertEquals, assertExists } from "@std/assert";
import { testing } from "@oak/oak";
import { Service } from "@common/service.ts";
import { AuthRouter } from "@service/account/route/auth.ts";
import { AccountRouter } from "@service/account/route/account.ts";
import { createTestClient, objectToReadableStream } from "@common/test.ts";

// Mock Account Service
const { service, client } = await createTestClient("Account", new AuthRouter(), new AccountRouter());
const token = await client.loginAs(Deno.env.get("DEFAULT_ADMIN_EMAIL")!, Deno.env.get("DEFAULT_ADMIN_PASSWORD")!);

Deno.test("Account Login", async () => {
    const { status, body } = await client.post("/api/v1/account/auth/login", {
        email: Deno.env.get("DEFAULT_ADMIN_EMAIL")!,
        password: Deno.env.get("DEFAULT_ADMIN_PASSWORD")!,
    });
    assertEquals(status, 200);
    assertEquals(body.message, "Login successful!");
    assertExists(body.token);
});

Deno.test("Account Registration and Deletion", async () => {
    const email = `testuser@lakeheadu.ca`;
    const password = "TestPassword123!";
    const firstName = "Bob";
    const lastName = "Smith";
    const startStudyYear = 2020;
    const endStudyYear = 2024;

    const { status, body } = await client.post("/api/v1/account/auth/register", {
        email, password, firstName, lastName, startStudyYear, endStudyYear
    });

    assertEquals(status, 201);
    const { message, id, token } = body;
    assertEquals(message, "User registered successfully!");
    assertExists(id);
    assertExists(token);

    await client.delete("/api/v1/account/" + id, body.token);
});

Deno.test("Get Current User", async () => {
    const { status, body } = await client.get("/api/v1/account", token);
    assertEquals(status, 200);
    assertEquals(body.email, Deno.env.get("DEFAULT_ADMIN_EMAIL"));
});


Deno.test("Get User By ID", async () => {
    const me = await client.get("/api/v1/account", token);
    assertEquals(me.status, 200);
    assertExists(me.body._id);
    const userId = me.body._id;

    const { status, body } = await client.get(`/api/v1/account/${userId}`, token);
    assertEquals(status, 200);
    assertEquals(body._id, userId);
    assertEquals(body.email, Deno.env.get("DEFAULT_ADMIN_EMAIL"));
});
