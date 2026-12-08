import { assert, assertEquals, assertExists, assertNotEquals } from "@std/assert";
import { createTestClient } from "@common/test.ts";
import { AuthRouter } from "@service/account/route/auth.ts";
import { AccountRouter } from "@service/account/route/account.ts";
import { RatingRouter } from "@service/account/route/rating.ts";
import { ListingRouter } from "@service/listing/route/listing.ts";
import { GroupChatRouter } from "@service/chat/route/groupchat.ts";
import { User } from "@common/model/user.ts";

const { client: accountClient } = await createTestClient("Account", new AuthRouter(), new AccountRouter(), new RatingRouter());
const { client: listingClient } = await createTestClient("Listing", new ListingRouter());
const { client: chatClient } = await createTestClient("Chat", new GroupChatRouter());

const clientUserId = accountClient.userId;

const testUserEmail = `testuser@lakeheadu.ca`;
const testUserEmail2 = `testuser2@lakeheadu.ca`;
const testUserPassword = "TestPassword123!";
const testUserFirstName = "Bob";
const testUserLastName = "Smith";
const testUserStartStudyYear = 2020;
const testUserEndStudyYear = 2024;

await User.deleteOne({ email: testUserEmail });
await User.deleteOne({ email: "outsider" + testUserEmail2 });

const { status: regStatus, body: testUser } = await accountClient.post("/api/v1/account/auth/register", {
    email: testUserEmail2,
    password: testUserPassword,
    firstName: testUserFirstName,
    lastName: testUserLastName,
    startStudyYear: testUserStartStudyYear,
    endStudyYear: testUserEndStudyYear
});

assertEquals(regStatus, 201);

const { status: outRegStatus, body: outsiderUser } = await accountClient.post("/api/v1/account/auth/register", {
    email: "outsider" + testUserEmail2,
    password: "outsider" + testUserPassword,
    firstName: "outsider" + testUserFirstName,
    lastName: "outsider" + testUserLastName,
    startStudyYear: testUserStartStudyYear,
    endStudyYear: testUserEndStudyYear
});

assertEquals(outRegStatus, 201);


const ownerToken = await accountClient.loginAs(Deno.env.get("DEFAULT_ADMIN_EMAIL")!, Deno.env.get("DEFAULT_ADMIN_PASSWORD")!);
const userToken = await accountClient.loginAs(testUserEmail2, testUserPassword);
const outsiderToken = await accountClient.loginAs("outsider" + testUserEmail2, "outsider" + testUserPassword);

const { body: listingBody } = await listingClient.post("/api/v1/listing", {
    title: "Chat Test Listing",
    descriptionText: "Listing used for chat tests.",
    imageUrl: "https://example.com/image.jpg",
    price: 100,
    quantity: 10,
    tags: ["test", "chat"],
}, ownerToken);


const listingId: string = listingBody.listing._id;
let chatId: string;



Deno.test("Create Chat Valid", async () => {
    const { status, body } = await chatClient.post("/api/v1/groupchat/create", { listing: listingId }, userToken);
    assertEquals(status, 201);
    assertExists(body._id);
    chatId = body._id;
});

Deno.test("Create Duplicate Chat", async () => {
    const { status, body } = await chatClient.post("/api/v1/groupchat/create", { listing: listingId }, userToken);
    assertNotEquals(status, 201);
    assertEquals(status >= 400, true);
});

/// /// Get by ID testing /// ///

Deno.test("Get Chat By Valid ID As Creator", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/${chatId}`, userToken);
    assertEquals(status, 200);
    assertEquals(body._id, chatId);
});

Deno.test("Get Chat By Valid ID As Listing Owner", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/${chatId}`, ownerToken);
    assertEquals(status, 200);
    assertEquals(body._id, chatId);
});

Deno.test("Get Chat By Invalid ID", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/invalid_id`, userToken);
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid ID");
});

Deno.test("Get Chat Without Auth", async () => {
    const { status } = await chatClient.get(`/api/v1/groupchat/${chatId}`);
    assertEquals(status, 401);
});

/// /// Get by listing testing /// ///

Deno.test("Get Chat By Listing As Creator", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/listing/${listingId}`, userToken);
    assertEquals(status, 200);
    assertEquals(body._id, chatId);
});

Deno.test("Get Chat By Invalid Listing ID", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/listing/INVALID_ID`, userToken);
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid ID");
});

Deno.test("Get Chat By Listing Without Auth", async () => {
    const { status } = await chatClient.get(`/api/v1/groupchat/listing/${listingId}`);
    assertEquals(status, 401);
});

/// /// List testing /// ///

Deno.test("List Chats", async () => {
    const { status, body } = await chatClient.get("/api/v1/groupchat/list", userToken);
    assertEquals(status, 200);
    assertEquals(Array.isArray(body.chats), true);
    assertEquals(body.page, 1);
    assertEquals(body.total >= 1, true);
    assertEquals(typeof body.totalPages, "number");
    assertEquals(typeof body.hasMore, "boolean");
    assertExists(body.chats.find((c: any) => c._id === chatId));
});

Deno.test("List Chats Only Includes Own Chats", async () => {
    const { status, body } = await chatClient.get("/api/v1/groupchat/list", outsiderToken);
    assertEquals(status, 200);
    assertEquals(body.chats.find((c: any) => c._id === chatId), undefined);
});

Deno.test("List Chats Without Auth", async () => {
    const { status } = await chatClient.get("/api/v1/groupchat/list");
    assertEquals(status, 401);
});

Deno.test("Send Message Valid", async () => {
    const { status, body } = await chatClient.post(`/api/v1/groupchat/${chatId}/send`, { content: "Hello, is this still available?" }, userToken);
    assertEquals(status, 201);
    assertExists(body);
    assertEquals(body.content, "Hello, is this still available?");
});

Deno.test("Send Message At Max Length", async () => {
    const { status } = await chatClient.post(`/api/v1/groupchat/${chatId}/send`, { content: "a".repeat(500) }, userToken);
    assertEquals(status, 201);
});

Deno.test("Send Message Too Long", async () => {
    const { status, body } = await chatClient.post(`/api/v1/groupchat/${chatId}/send`, { content: "a".repeat(501) }, userToken);
    assertEquals(status, 400);
    assertEquals(body.error, "Message must be between 1 and 500 characters long");
});


Deno.test("Send Message To Invalid Chat ID", async () => {
    const { status, body } = await chatClient.post(`/api/v1/groupchat/INVALID_ID/send`, { content: "hi" }, userToken);
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid ID");
});

Deno.test("Send Message As Non-Member", async () => {
    const { status } = await chatClient.post(`/api/v1/groupchat/${chatId}/send`, { content: "let me in" }, outsiderToken);
    assertEquals(status, 404);
});

Deno.test("Send Message Without Auth", async () => {
    const { status } = await chatClient.post(`/api/v1/groupchat/${chatId}/send`, { content: "hi" });
    assertEquals(status, 401);
});

Deno.test("Get Messages As Member", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/${chatId}/messages`, userToken);
    assertEquals(status, 200);
    assertEquals(Array.isArray(body), true);

    // system message from chat creation + the messages sent above
    assertExists(body.find((m: any) => m.type === "system"));
    assertExists(body.find((m: any) => m.content === "Hello, is this still available?"));
});

Deno.test("Get Messages Visible To Both Members", async () => {
    const buyer = await chatClient.get(`/api/v1/groupchat/${chatId}/messages`, userToken);
    const owner = await chatClient.get(`/api/v1/groupchat/${chatId}/messages`, ownerToken);
    assertEquals(owner.status, 200);
    assertEquals(owner.body.length, buyer.body.length);
});

Deno.test("Get Messages With Invalid ID", async () => {
    const { status, body } = await chatClient.get(`/api/v1/groupchat/INVALID_ID/messages`, userToken);
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid ID");
});

Deno.test("Get Messages As Non-Member", async () => {
    const { status } = await chatClient.get(`/api/v1/groupchat/${chatId}/messages`, outsiderToken);
    assertEquals(status, 404);
});

Deno.test("Get Messages Without Auth", async () => {
    const { status } = await chatClient.get(`/api/v1/groupchat/${chatId}/messages`);
    assertEquals(status, 401);
});


/// /// Unread testing /// ///

Deno.test("Unread Counts Messages From The Other Member", async () => {
    const { status, body } = await chatClient.get("/api/v1/groupchat/unread", ownerToken);
    assertEquals(status, 200);
    const chat = body.chats.find((c: any) => c._id === chatId);
    assertEquals(chat.unreadCount, 2); // the two messages the buyer sent above
});

Deno.test("Unread Skips Your Own Messages", async () => {
    const { body } = await chatClient.get("/api/v1/groupchat/unread", userToken);
    assertEquals(body.chats.find((c: any) => c._id === chatId), undefined);
});

Deno.test("List Chats Includes Unread Count", async () => {
    const { body } = await chatClient.get("/api/v1/groupchat/list", ownerToken);
    assertEquals(body.chats.find((c: any) => c._id === chatId).unreadCount, 2);
});

Deno.test("Mark Chat Read", async () => {
    const { status } = await chatClient.post(`/api/v1/groupchat/${chatId}/read`, {}, ownerToken);
    assertEquals(status, 200);

    const { body } = await chatClient.get("/api/v1/groupchat/unread", ownerToken);
    assertEquals(body.chats.find((c: any) => c._id === chatId), undefined);
});

Deno.test("Mark Chat Read As Non-Member", async () => {
    const { status } = await chatClient.post(`/api/v1/groupchat/${chatId}/read`, {}, outsiderToken);
    assertEquals(status, 404);
});

Deno.test("Unread Without Auth", async () => {
    const { status } = await chatClient.get("/api/v1/groupchat/unread");
    assertEquals(status, 401);
});

Deno.test("Delete Test User", async () => {
    const { status, body } = await accountClient.get(`/api/v1/account/${testUser.id}`, ownerToken);
    assertEquals(status, 200);
    const userId = body._id;
    const { status: deleteStatus } = await accountClient.delete(`/api/v1/account/${userId}`, ownerToken);
    assertEquals(deleteStatus, 200);
});


Deno.test("Delete Outsider User", async () => {
    const { status, body } = await accountClient.get(`/api/v1/account/${outsiderUser.id}`, ownerToken);
    assertEquals(status, 200);
    const userId = body._id;
    const { status: deleteStatus } = await accountClient.delete(`/api/v1/account/${userId}`, ownerToken);
    assertEquals(deleteStatus, 200);
});