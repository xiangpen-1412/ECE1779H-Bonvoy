// With a running frontend configured for the isolated API URL below:
// PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/smoke-composer.mjs
// BROWSER_EXECUTABLE optionally points to a compatible Chromium browser.
import assert from "node:assert/strict";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const frontend = new URL(process.env.FRONTEND_URL || "http://localhost:3000");
const api = new URL(process.env.SMOKE_API_URL || "http://localhost:4000");
if (![frontend, api].every(url => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("Use loopback-only frontend and API addresses for the composer smoke.");
}
const accountId = "79e33adf-672a-4792-bcd7-3a1de00d65f0";
const postId = "79e33adf-672a-4792-bcd7-3a1de00d65f1";
const localId = "79e33adf-672a-4792-bcd7-3a1de00d65f2";
const createdAt = "2026-01-01T00:00:00.000Z";
const author = { id: accountId, firstName: "Demo", lastName: "Tester" };
const saved = { id: localId, slug: "saved", name: "A saved place", country: null, summary: null, subtitle: null, attribution: null, tags: [] };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMwnvkfAALOAcwsi6irAAAAAElFTkSuQmCC", "base64");
const post = { id: postId, title: "A synthetic story", content: "Fixture only #hiking", tags: ["hiking"], author, destination: null, createdAt, updatedAt: createdAt, likeCount: 0, image: null };
const requests = { posts: [], uploads: [], edits: [] };
const unexpected = [];
let bookmarked = false;
let rating = null;
let signedIn = true;
let downloadRequested = false;
let releaseOld;
let finishOld;
const oldCanReply = new Promise(resolve => { releaseOld = resolve; });
const oldHasReplied = new Promise(resolve => { finishOld = resolve; });

const browser = await playwright.chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await context.route("**/*", async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === frontend.origin) return route.continue();
        if (url.origin !== api.origin) return route.abort();
        const headers = {
            "access-control-allow-origin": frontend.origin,
            "access-control-allow-credentials": "true",
            "access-control-allow-headers": "authorization, content-type, x-request-id",
            "access-control-allow-methods": "GET, POST, PUT, PATCH, OPTIONS",
        };
        const method = request.method();
        const path = url.pathname;
        if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
        const ok = (data, status = 200) => route.fulfill({ status, headers, json: { success: true, code: "SUCCESS", message: "Success", data } });
        const fail = (status, code, message) => route.fulfill({ status, headers, json: { success: false, code, message, data: null } });
        if (path === "/api/auth/login") return fail(401, "AUTH_INVALID_CREDENTIALS", "Invalid email or password.");
        if (path === "/api/auth/token/refresh" && !signedIn) return fail(401, "AUTH_REFRESH_TOKEN_INVALID", "Sign in again.");
        if (path === "/api/auth/token/refresh") return ok({ accessToken: "synthetic-test-value" });
        if (path === "/fixture.png") return route.fulfill({ status: 200, headers, contentType: "image/png", body: png });
        if (request.headers().authorization !== "Bearer synthetic-test-value") {
            unexpected.push("Missing session header for " + path);
            return fail(401, "AUTH_TOKEN_REQUIRED", "Synthetic session required.");
        }
        if (path === "/api/auth/me") return ok({ user: { ...author, email: "fixture@example.test", status: "ACTIVE", emailVerified: true }, session: {} });
        if (path === "/api/destinations/" + localId) return ok(saved);
        if (path === "/api/destinations") return ok({ items: [saved], page: 1, pageSize: 30, total: 1 });
        if (path === "/api/places/search") {
            const q = url.searchParams.get("q");
            if (q === "old location") await oldCanReply;
            const items = q === "old location"
                ? [{ placeId: "stale_fixture_7", name: "Stale place fixture", subtitle: "Toronto", attribution: "Synthetic map credit" }]
                : [
                    { placeId: "selected_fixture_42", name: "New place fixture", subtitle: "Toronto", attribution: "Synthetic map credit" },
                    { placeId: "other_fixture_43", name: "Another place fixture", subtitle: "Ontario", attribution: "Synthetic map credit" },
                ];
            await ok({ items }).catch(() => {});
            if (q === "old location") finishOld();
            return;
        }
        if (path === "/api/posts" && method === "POST") {
            requests.posts.push(request.postDataJSON());
            return ok(post, 201);
        }
        if (path.endsWith("/image") && method === "PUT") {
            requests.uploads.push({ path, mimeType: request.headers()["content-type"], bytes: request.postDataBuffer().toString("latin1") });
            if (requests.uploads.length === 1) return fail(503, "IMAGE_UNAVAILABLE", "Synthetic storage interruption.");
            post.image = { mimeType: "image/png", size: png.length };
            return ok({ postId, image: post.image });
        }
        if (method === "PATCH" && path === "/api/posts/" + postId) {
            const body = request.postDataJSON();
            requests.edits.push(body);
            post.content = body.content;
            post.tags = [];
            return ok(post);
        }
        if (method === "GET" && path === "/api/posts/" + postId) return ok(post);
        if (method === "GET" && path === "/api/posts/" + postId + "/image-url") {
            if (url.searchParams.get("download") === "true") downloadRequested = true;
            return ok({ url: api.origin + "/fixture.png", expiresAt: "2099-01-01T00:00:00.000Z" });
        }
        if (path.endsWith("/comments")) return ok({ items: [], page: 1, pageSize: 20, total: 0 });
        if (path.endsWith("/like")) return ok({ postId, liked: false });
        if (path.endsWith("/bookmark")) { bookmarked = method === "PUT"; return ok({ postId, bookmarked }); }
        if (path === "/api/user/me/visits") return ok({ items: rating === null ? [] : [{ destinationId: localId, rating, createdAt, destination: saved }], page: 1, pageSize: 20, total: rating === null ? 0 : 1 });
        if (path === "/api/destinations/" + localId + "/visit") { rating = request.postDataJSON().rating; return ok({ destinationId: localId, rating, createdAt }); }
        if (path === "/api/user/me/bookmarks") return ok({ items: bookmarked ? [{ createdAt, post }] : [], page: 1, pageSize: 20, total: Number(bookmarked) });
        unexpected.push(method + " " + path);
        return fail(404, "TEST_ROUTE_NOT_FOUND", "Unhandled fixture route.");
    });

    const page = await context.newPage();
    await page.goto(new URL("/posts/new?destination=" + localId, frontend).href);
    await page.getByLabel("Title", { exact: true }).fill(post.title);
    await page.getByRole("textbox", { name: /^Story/ }).fill(post.content);
    page.on("dialog", dialog => dialog.accept());
    await page.reload();
    await page.getByRole("button", { name: "Restore draft", exact: true }).click();
    assert.equal(await page.getByLabel("Title", { exact: true }).inputValue(), post.title);
    assert.equal(await page.getByRole("textbox", { name: /^Story/ }).inputValue(), post.content);
    page.removeAllListeners("dialog");
    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("link", { name: "Cancel", exact: true }).click();
    assert.match(page.url(), /posts\/new/);
    const search = page.getByRole("combobox", { name: "Find a destination" });
    const suggestions = page.getByRole("listbox", { name: "Place suggestions" });
    const selectedDestination = page.getByRole("button", { name: "Clear destination" }).locator("..");
    await selectedDestination.getByText("A saved place", { exact: true }).waitFor();
    const formPositions = () => page.evaluate(() => [
        document.querySelector("legend"),
        document.querySelector('input[type="file"]'),
    ].map(element => {
        const rect = element.getBoundingClientRect();
        return [rect.left + window.scrollX, rect.top + window.scrollY];
    }));
    const beforeSearch = await formPositions();
    const oldSent = page.waitForRequest(request => request.method() === "GET" && new URL(request.url()).searchParams.get("q") === "old location");
    await search.fill("old location");
    await oldSent;
    assert.deepEqual(await formPositions(), beforeSearch, "loading must not move Categories or Photo");
    await search.fill("new location");
    const newPlace = suggestions.getByRole("option", { name: /New place fixture/ });
    await newPlace.waitFor();
    assert.equal(await search.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await formPositions(), beforeSearch, "suggestions must not move Categories or Photo");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "suggestions must fit the mobile viewport");
    await newPlace.tap();
    await suggestions.waitFor({ state: "hidden" });
    assert.equal(await search.inputValue(), "");
    await selectedDestination.getByText(/^New place fixture/).waitFor();
    assert.equal(await selectedDestination.getByText("· Synthetic map credit", { exact: true }).isVisible(), true);
    releaseOld();
    await oldHasReplied;
    assert.equal(await page.getByText("Stale place fixture").count(), 0);
    assert.equal(await search.getAttribute("aria-expanded"), "false");

    await search.fill("another query");
    await suggestions.waitFor();
    await search.press("ArrowUp");
    const otherPlace = suggestions.getByRole("option", { name: /Another place fixture/ });
    assert.equal(await search.getAttribute("aria-activedescendant"), await otherPlace.getAttribute("id"));
    await search.press("Escape");
    await suggestions.waitFor({ state: "hidden" });
    await selectedDestination.getByText(/^New place fixture/).waitFor();
    await search.fill("try again");
    await suggestions.waitFor();
    await search.press("Enter");
    assert.equal(await suggestions.isVisible(), true, "Enter without an active suggestion must leave the form open");
    assert.equal(requests.posts.length, 0, "Enter in the search field must not publish the story");
    await search.press("ArrowDown");
    await search.press("ArrowDown");
    await search.press("Enter");
    await suggestions.waitFor({ state: "hidden" });
    await selectedDestination.getByText(/^Another place fixture/).waitFor();
    assert.equal(await search.inputValue(), "");
    assert.equal(requests.posts.length, 0, "selecting a suggestion with Enter must not publish the story");
    await page.locator('input[type="file"]').setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Publish post" }).click();
    await page.getByRole("alert").filter({ hasText: "Your story was saved" }).waitFor();
    assert.deepEqual(requests.posts, [{ title: post.title, content: post.content, tags: [], placeId: "other_fixture_43" }]);
    assert.equal(requests.uploads.length, 1);
    assert.equal(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith("bonvoy:draft:")).length), 0);
    await page.getByRole("button", { name: "Retry photo upload" }).click();
    await page.waitForURL("**/posts/" + postId);
    await page.getByRole("heading", { name: post.title }).waitFor();
    await page.waitForFunction(() => Boolean(document.querySelector("img.story-photo")?.naturalWidth));
    assert.equal(requests.posts.length, 1, "upload retry must not publish another post");
    assert.equal(requests.uploads.length, 2);
    for (const upload of requests.uploads) {
        assert.equal(upload.path, "/api/posts/" + postId + "/image");
        assert.match(upload.mimeType, /^multipart\/form-data; boundary=/);
        assert.match(upload.bytes, /name="file"; filename="fixture\.png"/);
    }
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    const hiking = page.getByRole("checkbox", { name: "hiking" });
    await hiking.waitFor();
    assert.equal(await hiking.isChecked(), false, "an extracted hashtag must not silently become an editable legacy category");
    await page.getByRole("textbox", { name: /^Story/ }).fill("Edited fixture without hashtag");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("**/posts/" + postId);
    await page.getByRole("article").getByText("Edited fixture without hashtag", { exact: true }).waitFor();
    assert.deepEqual(requests.edits, [{ title: post.title, content: "Edited fixture without hashtag" }], "untouched categories are left to the server");
    await page.getByRole("button", { name: "Download photo", exact: true }).click();
    await page.getByRole("link", { name: "Save photo to your device" }).waitFor();
    assert.equal(downloadRequested, true);
    await page.getByRole("button", { name: "Bookmark", exact: true }).click();
    await page.getByRole("button", { name: "Remove bookmark", exact: true }).waitFor();
    assert.equal(bookmarked, true);
    await page.goto(new URL("/saved", frontend).href);
    await page.getByRole("link", { name: post.title }).waitFor();
    await page.getByRole("button", { name: "Remove bookmark", exact: true }).click();
    await page.getByText("Nothing here yet.").waitFor();
    assert.equal(bookmarked, false);
    post.destination = saved;
    await page.goto(new URL("/posts/" + postId, frontend).href);
    await page.getByLabel("Visit score (optional)").selectOption("4");
    await page.getByRole("button", { name: "Mark visited", exact: true }).click();
    await page.getByRole("button", { name: "Update visit", exact: true }).waitFor();
    assert.equal(rating, 4);
    await page.reload();
    await page.getByRole("button", { name: "Update visit", exact: true }).waitFor();
    assert.equal(await page.getByLabel("Visit score (optional)").inputValue(), "4");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "mobile page must not overflow");
    await page.evaluate(() => {
        Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async text => { window.sharedLink = text; } } });
    });
    await page.getByRole("button", { name: "Share post", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Post link copied." }).waitFor();
    assert.equal(await page.evaluate(() => window.sharedLink), frontend.origin + "/posts/" + postId);
    await page.evaluate(() => {
        Object.defineProperty(navigator, "share", { configurable: true, value: async () => { throw new DOMException("Cancelled", "AbortError"); } });
        window.sharedLink = "";
    });
    await page.getByRole("button", { name: "Share post", exact: true }).click();
    assert.equal(await page.evaluate(() => window.sharedLink), "", "cancelled native share must not copy");
    await page.evaluate(() => {
        Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("Clipboard denied"); } } });
    });
    await page.getByRole("button", { name: "Share post", exact: true }).click();
    assert.equal(await page.getByLabel("Post link", { exact: true }).inputValue(), frontend.origin + "/posts/" + postId);
    signedIn = false;
    await page.goto(new URL("/login", frontend).href);
    await page.getByLabel("Email address", { exact: true }).fill("fixture@example.test");
    await page.getByLabel("Password", { exact: true }).fill("incorrect-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Invalid email or password." }).waitFor();
    assert.match(page.url(), /login/);
    assert.deepEqual(unexpected, []);
    console.log("PASS: draft recovery, navigation cancellation, downloads, bookmarks, visit ratings, failed login, stationary Categories and Photo during place search, mobile tap and keyboard selection, Escape, stale search superseded, external ID retained, multipart retry, and legacy category handling.");
} finally {
    releaseOld();
    await browser.close();
}
