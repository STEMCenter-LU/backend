import { assertEquals, assertExists } from "@std/assert";
import { testing } from "@oak/oak";
import { Service } from "@common/service.ts";
import { AuthRouter } from "@service/account/route/auth.ts";
import { AccountRouter } from "@service/account/route/account.ts";
import { ListingRouter } from "@service/listing/route/listing.ts";
import { RatingRouter } from "@service/account/route/rating.ts";
import { createTestClient, objectToReadableStream } from "@common/test.ts";

// Mock Account Service
const { service: accountService, client: accountClient } = await createTestClient("Account", new AuthRouter(), new AccountRouter(), new RatingRouter());
const { service: listingService, client: listingClient } = await createTestClient("Listing", new ListingRouter());

const token = await accountClient.loginAs(Deno.env.get("DEFAULT_ADMIN_EMAIL")!, Deno.env.get("DEFAULT_ADMIN_PASSWORD")!);

const valid_listing = {
    title: "Test Listing",
    descriptionText: "This is a test listing.",
    imageUrl: "https://example.com/image.jpg",
    price: 100,
    quantity: 10,
    tags: ["test", "listing"],
};

const invalid_listing = {
    title: "Invalid Listing",
    descriptionText: "This listing has not enough information."
}

/// /// Create testing /// ///

Deno.test("Create Valid Listing", async () => {
    const { status, body } = await listingClient.post("/api/v1/listing", valid_listing, token);

    // remove the listing after creation to avoid cluttering the database
    await listingClient.delete(`/api/v1/listing/${body.listing._id}`, token);
    assertExists(body.listing);

    assertEquals(status, 201);
    assertEquals(body.message, "Listing created successfully");
});

Deno.test("Create Invalid Listing", async () => {
    const { status, body } = await listingClient.post("/api/v1/listing", invalid_listing, token);
    assertEquals(status, 400);
});

Deno.test("Create Listing Without Auth", async () => {
    const { status, body } = await listingClient.post("/api/v1/listing", valid_listing);
    assertEquals(status, 401);
});

/// /// Get testing /// ///

Deno.test("Get All Listings", async () => {
    const { status, body } = await listingClient.get("/api/v1/listing");
    assertEquals(status, 200);
    assertExists(body);
    assertEquals(Array.isArray(body), true);
});

// test for getting listings with a search query
Deno.test("Get Listings With Search Query", async () => {
    // First, create a listing to ensure there is at least one listing to search for
    const createRes = await listingClient.post("/api/v1/listing", valid_listing, token);
    const listingId = createRes.body.listing._id;


    const { status, body } = await listingClient.get("/api/v1/listing?q=Test Listing");
    assertEquals(status, 200);
    assertExists(body);
    assertEquals(Array.isArray(body), true);

    // ensure that the created listing is in the search results
    const foundListing = body.find((listing: any) => listing._id === listingId);
    assertExists(foundListing);

    // remove the listing after creation to avoid cluttering the database
    await listingClient.delete(`/api/v1/listing/${listingId}`, token);
});

// test for getting listings with a limit query
Deno.test("Get Listings With Limit Query", async () => {
    const { status, body } = await listingClient.get("/api/v1/listing?limit=5");
    assertEquals(status, 200);
    assertExists(body);
    assertEquals(Array.isArray(body), true);
    assertEquals(body.length <= 5, true);
});



Deno.test("Get Listing By Valid ID", async () => {
    // First, create a listing to get its ID
    const createRes = await listingClient.post("/api/v1/listing", valid_listing, token);
    const listingId = createRes.body.listing._id;

    const { status, body } = await listingClient.get(`/api/v1/listing/${listingId}`);

    // remove the listing after creation to avoid cluttering the database
    await listingClient.delete(`/api/v1/listing/${listingId}`, token);

    assertEquals(status, 200);
    assertExists(body);
    assertEquals(body._id, listingId);
});

Deno.test("Get Listing By Invalid ID", async () => {
    const { status, body } = await listingClient.get("/api/v1/listing/invalid-id");
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid listing ID");
});

/// /// Edit testing /// ///
const updatedListing = {
    title: "Updated Test Listing",
    descriptionText: "This is an updated test listing.",
    imageUrl: "https://example.com/updated-image.jpg",
    price: 150,
    quantity: 5,
    tags: ["updated", "test", "listing"],
};

Deno.test("Edit Listing By Valid ID", async () => {
    // First, create a listing to get its ID
    const createRes = await listingClient.post("/api/v1/listing", valid_listing, token);
    const listingId = createRes.body.listing._id;

    const { status, body } = await listingClient.put(`/api/v1/listing/${listingId}`, updatedListing, token);
    // remove the listing after creation to avoid cluttering the database
    await listingClient.delete(`/api/v1/listing/${listingId}`, token);

    assertEquals(status, 200);
});

Deno.test("Edit Listing By Invalid ID", async () => {
    const { status, body } = await listingClient.put("/api/v1/listing/invalid-id", updatedListing, token);
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid listing ID");
});

Deno.test("Edit Listing Without Auth", async () => {
    // First, create a listing to get its ID
    const createRes = await listingClient.post("/api/v1/listing", valid_listing, token);
    const listingId = createRes.body.listing._id;

    const { status, body } = await listingClient.put(`/api/v1/listing/${listingId}`, updatedListing);
    // remove the listing after creation to avoid cluttering the database
    await listingClient.delete(`/api/v1/listing/${listingId}`, token);
    assertEquals(status, 401);
});

/// /// Delete testing /// ///
Deno.test("Delete Listing By Valid ID", async () => {
    // First, create a listing to get its ID
    const createRes = await listingClient.post("/api/v1/listing", valid_listing, token);
    const listingId = createRes.body.listing._id;

    const { status, body } = await listingClient.delete(`/api/v1/listing/${listingId}`, token);
    assertEquals(status, 200);
    assertEquals(body.message, "Listing deleted successfully");
});

Deno.test("Delete Listing By Invalid ID", async () => {
    const { status, body } = await listingClient.delete("/api/v1/listing/invalid-id", token);
    assertEquals(status, 400);
    assertEquals(body.error, "Invalid listing ID");
});

Deno.test("Delete Listing Without Auth", async () => {
    // First, create a listing to get its ID
    const createRes = await listingClient.post("/api/v1/listing", valid_listing, token);
    const listingId = createRes.body.listing._id;

    const { status, body } = await listingClient.delete(`/api/v1/listing/${listingId}`);

    // remove the listing after creation to avoid cluttering the database
    await listingClient.delete(`/api/v1/listing/${listingId}`, token);
    assertEquals(status, 401);
});