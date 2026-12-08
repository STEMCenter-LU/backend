import { assertEquals, assertExists } from "@std/assert";
import { testing } from "@oak/oak";
import { Service } from "@common/service.ts";
import { AuthRouter } from "@service/account/route/auth.ts";
import { AccountRouter } from "@service/account/route/account.ts";
import { RatingRouter } from "@service/account/route/rating.ts";
import { google } from "@common/google.ts";
import { User } from "@common/model/user.ts";
import { createTestClient, objectToReadableStream } from "@common/test.ts";
import { User } from "@common/model/user.ts";

// Mock Account Service
const { service, client } = await createTestClient("Account", new AuthRouter(), new AccountRouter(), new RatingRouter());
const clientToken = await client.loginAs(Deno.env.get("DEFAULT_ADMIN_EMAIL")!, Deno.env.get("DEFAULT_ADMIN_PASSWORD")!);

const clientUserId = client.userId;

const testUserEmail = `testuser@lakeheadu.ca`;
const testUserEmail2 = `testuser2@lakeheadu.ca`;
const testUserPassword = "TestPassword123!";
const testUserFirstName = "Bob";
const testUserLastName = "Smith";
const testUserStartStudyYear = 2020;
const testUserEndStudyYear = 2024;

await User.deleteOne({ email: testUserEmail });
await User.deleteOne({ email: testUserEmail2 });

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
    const email = testUserEmail;
    const password = testUserPassword;
    const firstName = testUserFirstName;
    const lastName = testUserLastName;
    const startStudyYear = testUserStartStudyYear;
    const endStudyYear = testUserEndStudyYear;

    const { status, body } = await client.post("/api/v1/account/auth/register", {
        email, password, firstName, lastName, startStudyYear, endStudyYear
    });

    assertEquals(status, 201);
    const { message, id, token } = body;
    assertEquals(message, "User registered successfully!");
    assertExists(id);
    assertExists(token);

    await client.delete("/api/v1/account/" + id, token);
});

Deno.test("Get Current User", async () => {
    const { status, body } = await client.get("/api/v1/account", clientToken);
    assertEquals(status, 200);
    assertEquals(body.email, Deno.env.get("DEFAULT_ADMIN_EMAIL"));
});


Deno.test("Get User By ID", async () => {
    const me = await client.get("/api/v1/account", clientToken);
    assertEquals(me.status, 200);
    assertExists(me.body._id);
    const userId = me.body._id;

    const { status, body } = await client.get(`/api/v1/account/${userId}`, clientToken);
    assertEquals(status, 200);
    assertEquals(body._id, userId);
    assertEquals(body.email, Deno.env.get("DEFAULT_ADMIN_EMAIL"));
});

// rating tests
// create a second user to rate
const { status: regStatus, body: testUser } = await client.post("/api/v1/account/auth/register", {
    email: testUserEmail2,
    password: testUserPassword,
    firstName: testUserFirstName,
    lastName: testUserLastName,
    startStudyYear: testUserStartStudyYear,
    endStudyYear: testUserEndStudyYear
});

assertEquals(regStatus, 201);

// Create a rating for the listing
const ratingData = {
    rating: 5,
    comment: "Excellent listing!",
    reviewee: testUser.id
};

Deno.test("Create Rating", async () => {
    const { status, body } = await client.post("/api/v1/rating", ratingData, clientToken);
    assertEquals(status, 201);
    assertEquals(body.rating, ratingData.rating);
    assertEquals(body.comment, ratingData.comment);
    assertEquals(body.Reviewee, ratingData.reviewee);
});

Deno.test("Get Ratings for User", async () => {
    const { status, body } = await client.get(`/api/v1/rating/user/${testUser.id}`, clientToken);
    assertEquals(status, 200);
    assertExists(body);
    // ensure that there is at least 1 rating for the user
    assertEquals(body.length >= 1, true);
    assertEquals(body[0].Reviewee._id, testUser.id);
    assertEquals(body[0].Reviewer._id, clientUserId);
    assertEquals(body[0].rating, ratingData.rating);
    assertEquals(body[0].comment, ratingData.comment);
});

// get rating by id test
Deno.test("Get Rating By ID", async () => {
    const ratingsResponse = await client.get(`/api/v1/rating/user/${testUser.id}`, clientToken);
    assertEquals(ratingsResponse.status, 200);
    const ratingId = ratingsResponse.body[0]._id;

    const { status, body } = await client.get(`/api/v1/rating/${ratingId}`);
    assertEquals(status, 200);
    assertExists(body);
    assertEquals(body._id, ratingId);
    assertEquals(body.Reviewee._id, ratingData.reviewee);
    assertEquals(body.Reviewer._id, clientUserId);
    assertEquals(body.rating, ratingData.rating);
    assertEquals(body.comment, ratingData.comment);
});

Deno.test("Get Average Rating for User", async () => {
    const { status, body } = await client.get(`/api/v1/rating/user/${testUser.id}/average`, clientToken);
    assertEquals(status, 200);
    assertExists(body);
    assertEquals(body.average, ratingData.rating);
});

// update rating test
Deno.test("Update Rating", async () => {
    // First, get the rating ID
    const ratingsResponse = await client.get(`/api/v1/rating/user/${testUser.id}`, clientToken);
    assertEquals(ratingsResponse.status, 200);
    const ratingId = ratingsResponse.body[0]._id;
    const updatedRatingData = {
        rating: 4,
        comment: "Updated comment."
    };
    const { status, body } = await client.put(`/api/v1/rating/${ratingId}`, updatedRatingData, clientToken);
    assertEquals(status, 200);
    assertEquals(body.rating, updatedRatingData.rating);
    assertEquals(body.comment, updatedRatingData.comment);
});


Deno.test("Delete Rating", async () => {
    // First, get the rating ID
    const ratingsResponse = await client.get(`/api/v1/rating/user/${testUser.id}`, clientToken);
    assertEquals(ratingsResponse.status, 200);
    const ratingId = ratingsResponse.body[0]._id;
    const { status } = await client.delete(`/api/v1/rating/${ratingId}`, clientToken);
    assertEquals(status, 200);
});

// delete the test user
Deno.test("Delete Test User", async () => {
    const { status, body } = await client.get(`/api/v1/account/${testUser.id}`, clientToken);
    assertEquals(status, 200);
    const userId = body._id;
    const { status: deleteStatus } = await client.delete(`/api/v1/account/${userId}`, clientToken);
    assertEquals(deleteStatus, 200);
});

// role management
Deno.test("Change Roles", async () => {
    const roleUserEmail = "roleuser@lakeheadu.ca";
    const { body: roleUser } = await client.post("/api/v1/account/auth/register", {
        email: roleUserEmail,
        password: testUserPassword,
        firstName: testUserFirstName,
        lastName: testUserLastName,
        startStudyYear: testUserStartStudyYear,
        endStudyYear: testUserEndStudyYear
    });
    assertExists(roleUser.id);

    try {
        // a student can't list users or change roles
        const studentList = await client.get("/api/v1/account/all", roleUser.token);
        assertEquals(studentList.status, 403);
        const studentPatch = await client.patch(`/api/v1/account/${roleUser.id}/role`, { role: "admin" }, roleUser.token);
        assertEquals(studentPatch.status, 403);

        // the admin sees everyone
        const list = await client.get("/api/v1/account/all", clientToken);
        assertEquals(list.status, 200);
        assertEquals(list.body.some((u: { _id: string }) => u._id === roleUser.id), true);

        // promote, then check it stuck
        const promoted = await client.patch(`/api/v1/account/${roleUser.id}/role`, { role: "moderator" }, clientToken);
        assertEquals(promoted.status, 200);
        assertEquals(promoted.body.roles, ["moderator"]);
        const fetched = await client.get(`/api/v1/account/${roleUser.id}`, clientToken);
        assertEquals(fetched.body.roles, ["moderator"]);

        // a role that doesn't exist
        const bad = await client.patch(`/api/v1/account/${roleUser.id}/role`, { role: "owner" }, clientToken);
        assertEquals(bad.status, 400);

        // the admin can't change their own role
        const self = await client.patch(`/api/v1/account/${clientUserId}/role`, { role: "student" }, clientToken);
        assertEquals(self.status, 403);
    } finally {
        await client.delete(`/api/v1/account/${roleUser.id}`, clientToken);
    }
});
// google sign in, google.verify is stubbed so we don't need real google tokens
const googleEmail = "googletest@lakeheadu.ca";
const goodClaims = { sub: "google-test-sub", email: googleEmail, email_verified: true, hd: "lakeheadu.ca", given_name: "Gina", family_name: "Google" };
const realVerify = google.verify;
// the fake "token" is just the claims as json, "bad" throws like a failed signature
google.verify = (idToken: string) => idToken === "bad" ? Promise.reject(new Error("bad token")) : Promise.resolve(JSON.parse(idToken));
const googleToken = (claims: object) => JSON.stringify(claims);

Deno.test("Google Login Rejects Missing Token", async () => {
    const { status } = await client.post("/api/v1/account/auth/google", {});
    assertEquals(status, 400);
});

Deno.test("Google Login Rejects Bad Token", async () => {
    const { status } = await client.post("/api/v1/account/auth/google", { idToken: "bad" });
    assertEquals(status, 401);
});

Deno.test("Google Login Rejects Wrong Domain", async () => {
    const wrong = { ...goodClaims, email: "someone@gmail.com", hd: undefined };
    const { status, body } = await client.post("/api/v1/account/auth/google", { idToken: googleToken(wrong) });
    assertEquals(status, 403);
    assertEquals(body.error, "Only Google accounts from a registered school can sign in.");

    // hd says lakehead but the email is not
    const forged = { ...goodClaims, email: "someone@gmail.com" };
    const res = await client.post("/api/v1/account/auth/google", { idToken: googleToken(forged) });
    assertEquals(res.status, 403);

    // school email but not managed by the school's google workspace (no hd)
    const unmanaged = { ...goodClaims, hd: undefined };
    const res2 = await client.post("/api/v1/account/auth/google", { idToken: googleToken(unmanaged) });
    assertEquals(res2.status, 403);
});

Deno.test("Google Login Rejects Unverified Email", async () => {
    const { status } = await client.post("/api/v1/account/auth/google", { idToken: googleToken({ ...goodClaims, email_verified: false }) });
    assertEquals(status, 403);
});

Deno.test("Google Login Creates User Then Reuses It", async () => {
    await User.deleteOne({ email: googleEmail });

    const first = await client.post("/api/v1/account/auth/google", { idToken: googleToken(goodClaims) });
    assertEquals(first.status, 201);
    assertEquals(first.body.created, true);
    assertExists(first.body.token);

    const second = await client.post("/api/v1/account/auth/google", { idToken: googleToken(goodClaims) });
    assertEquals(second.status, 200);
    assertEquals(second.body.created, false);
    assertEquals(second.body.id, first.body.id);
    assertEquals(await User.countDocuments({ email: googleEmail }), 1);
});

Deno.test("Google Login Rejects A Different Google Account For The Same Email", async () => {
    await User.deleteOne({ email: googleEmail });

    const first = await client.post("/api/v1/account/auth/google", { idToken: googleToken(goodClaims) });
    assertEquals(first.status, 201);

    const second = await client.post("/api/v1/account/auth/google", { idToken: googleToken({ ...goodClaims, sub: "other-sub" }) });
    assertEquals(second.status, 401);

    // the original link is untouched
    const user = await User.findOne({ email: googleEmail });
    assertEquals(user?.googleId, goodClaims.sub);
});

Deno.test("Google Only User Cannot Password Login", async () => {
    const { status } = await client.post("/api/v1/account/auth/login", { email: googleEmail, password: "anything" });
    assertEquals(status, 401);

    // clean up and put the real verify back
    await User.deleteOne({ email: googleEmail });
    google.verify = realVerify;
});
