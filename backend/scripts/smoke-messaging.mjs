// Run against a local API backed by a test database with three active, email-verified accounts.
// SMOKE_ACCOUNTS_FILE must point to a JSON array of three {email, password} objects with .test addresses.
// SMOKE_API_URL and FRONTEND_URL must match the local API and its configured frontend origin.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const api = loopbackOrigin(process.env.SMOKE_API_URL || "http://localhost:4000");
const frontend = loopbackOrigin(process.env.FRONTEND_URL || "http://localhost:3000");
const accountsFile = process.env.SMOKE_ACCOUNTS_FILE;
assert.ok(accountsFile, "Set SMOKE_ACCOUNTS_FILE to the verified test account fixture.");
const accounts = JSON.parse(await readFile(accountsFile, "utf8"));
assert.ok(Array.isArray(accounts) && accounts.length === 3, "Supply three test accounts.");
for (const account of accounts) {
    assert.ok(
        typeof account?.email === "string" && /^[^@\s]+@[^@\s]+\.test$/i.test(account.email)
        && typeof account.password === "string" && account.password.length > 0,
        "Each account needs a .test address and a password.",
    );
}
assert.equal(new Set(accounts.map(account => account.email.toLowerCase())).size, 3, "Supply distinct test accounts.");

const inbox = "/api/conversations";
const newMessage = body => ({ body, clientMessageId: randomUUID() });

function loopbackOrigin(value) {
    const url = new URL(value);
    assert.ok(
        ["http:", "https:"].includes(url.protocol)
        && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash,
        "Use a loopback origin for the messaging smoke test.",
    );
    return url.origin;
}

async function call(path, { session, body, status = 200, origin = frontend } = {}) {
    const method = body === undefined ? "GET" : "POST";
    const headers = { Origin: origin };
    if (session) headers.Authorization = "Bearer " + session.accessToken;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(new URL(path, api), {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    const label = method + " " + path;
    const expected = [status].flat();
    assert.ok(expected.includes(response.status), label + " returned " + response.status + ", expected " + expected.join(" or "));
    const payload = await response.json();
    assert.equal(payload.success, response.ok, label);
    if (path.startsWith(inbox)) {
        const json = JSON.stringify(payload).toLowerCase();
        assert.ok(!/"[^"]*email[^"]*"\s*:/i.test(json), label + " exposed an email field");
        for (const account of accounts) {
            assert.ok(!json.includes(account.email.toLowerCase()), label + " exposed an account address");
        }
        if (session) assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/i, label);
    }
    return payload;
}

async function signIn({ email, password }) {
    const { data } = await call("/api/auth/login", { body: { email, password } });
    assert.equal(data.user.emailVerified, true);
    assert.equal(data.user.status, "ACTIVE");
    assert.ok(data.accessToken, "Expected an authenticated test session.");
    return data;
}

await call(inbox, { status: 401 });
const [first, second, outsider] = await Promise.all(accounts.map(signIn));
const literal = newMessage("Trail notes <b>stay literal</b>\nSecond line & ☀");
const startA = { ...literal, recipientId: second.user.id };
const startB = { ...literal, body: "Reverse start", recipientId: first.user.id.toUpperCase() };
const [opened, retry, reversed] = await Promise.all([
    call(inbox, { session: first, body: startA, status: 201 }),
    call(inbox, { session: first, body: startA, status: 201 }),
    call(inbox, { session: second, body: startB, status: 201 }),
]);

assert.deepEqual(retry.data, opened.data, "Concurrent idempotent starts must return the same message.");
const { conversationId, message: firstMessage } = opened.data;
assert.equal(reversed.data.conversationId, conversationId, "A pair must share one conversation.");
assert.equal(firstMessage.senderId, first.user.id);
assert.equal(firstMessage.body, literal.body, "The API must preserve plain text and line breaks.");
assert.equal(reversed.data.message.senderId, second.user.id);
assert.notEqual(reversed.data.message.id, firstMessage.id, "Idempotency keys must be scoped to the sender.");

const thread = inbox + "/" + conversationId;
const messages = thread + "/messages";
const started = new Set([firstMessage.id, reversed.data.message.id]);
const initial = (await call(messages, { session: first })).data;
assert.ok(initial.items.length >= started.size, "The history must contain both accepted starts.");
const anchor = initial.items[0].id;
assert.deepEqual(new Set(initial.items.slice(0, 2).map(message => message.id)), started);

for (const [viewer, participant] of [[first, second.user], [second, first.user]]) {
    const [{ data: list }, { data: detail }] = await Promise.all([
        call(inbox, { session: viewer }),
        call(thread, { session: viewer }),
    ]);
    assert.equal(list.items.filter(item => item.id === conversationId).length, 1);
    assert.deepEqual(detail.participant, {
        id: participant.id, firstName: participant.firstName, lastName: participant.lastName,
    });
    assert.equal(detail.lastMessage.id, anchor);
}

const { data: outsiderInbox } = await call(inbox, { session: outsider });
assert.ok(!outsiderInbox.items.some(item => item.id === conversationId));
const missing = inbox + "/" + randomUUID();
const forbiddenReply = newMessage("Outsider message");
for (const [suffix, body] of [
    ["", undefined],
    ["/messages", undefined],
    ["/messages?after=" + anchor, undefined],
    ["/messages?cursor=" + anchor, undefined],
    ["/messages", forbiddenReply],
]) {
    const [denied, absent] = await Promise.all([
        call(thread + suffix, { session: outsider, body, status: 404 }),
        call(missing + suffix, { session: outsider, body, status: 404 }),
    ]);
    assert.deepEqual(
        [denied.code, denied.message, denied.data],
        [absent.code, absent.message, absent.data],
        "A nonparticipant must get the same failure as for a missing conversation.",
    );
}
await call(thread, { status: 401 });
await call(messages, { body: forbiddenReply, status: 401 });
await call(inbox, { session: first, body: { ...startA, recipientId: first.user.id }, status: 400 });
await call(inbox, { session: first, body: { ...startA, recipientId: randomUUID() }, status: 404 });
await call(inbox, { session: first, body: { ...startA, senderId: second.user.id }, status: 400 });
await call(messages, { session: first, body: { ...newMessage("Forged sender"), senderId: second.user.id }, status: 400 });
await call(messages, { session: first, body: newMessage("   "), status: 400 });
await call(messages, { session: first, body: newMessage("Embedded\u0000null"), status: 400 });
await call(messages, { session: first, body: newMessage("oversized".repeat(300)), status: 400 });
const wrongOrigin = new URL(frontend);
wrongOrigin.port = wrongOrigin.port === "1" ? "2" : "1";
await call(messages, { session: first, body: newMessage("Blocked origin"), origin: wrongOrigin.origin, status: 403 });
await call(messages + "?cursor=" + anchor + "&after=" + anchor, { session: first, status: 400 });

const reply = newMessage("Reply from the second traveler");
const { data: sent } = await call(messages, { session: second, body: reply, status: 201 });
assert.equal(sent.senderId, second.user.id);
assert.equal(sent.body, reply.body);
assert.deepEqual((await call(messages, { session: second, body: reply, status: 201 })).data, sent);
await call(messages, { session: second, body: { ...reply, body: "Changed reply" }, status: 409 });
await call(inbox, { session: first, body: { ...startA, body: "Changed first message" }, status: 409 });

const otherSends = await Promise.all([
    call(messages, { session: first, body: newMessage("Parallel first reply"), status: 201 }),
    call(messages, { session: second, body: newMessage("Parallel second reply"), status: 201 }),
]);
const messageIds = [sent.id, ...otherSends.map(result => result.data.id)];
const historyPages = [];
let before;
for (let i = 0; i < messageIds.length; i++) {
    const path = messages + "?limit=1" + (before ? "&cursor=" + encodeURIComponent(before) : "");
    const { data: page } = await call(path, { session: second });
    assert.equal(page.items.length, 1);
    historyPages.push(page.items[0].id);
    before = page.nextCursor;
    assert.ok(before, "Older history must still have a continuation.");
}
assert.deepEqual(new Set(historyPages), new Set(messageIds), "Newest-first history must contain each send once.");
const older = (await call(messages + "?limit=1&cursor=" + encodeURIComponent(before), { session: second })).data;
assert.equal(older.items[0].id, anchor);

let after = anchor;
for (let index = 0; index < messageIds.length; index++) {
    const { data: page } = await call(messages + "?limit=1&after=" + encodeURIComponent(after), { session: first });
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].id, historyPages[historyPages.length - 1 - index], "Incremental results must arrive oldest first.");
    after = page.items[0].id;
    assert.equal(page.nextCursor, index < messageIds.length - 1 ? after : null);
}
const caughtUp = (await call(messages + "?after=" + encodeURIComponent(after), { session: first })).data;
assert.deepEqual([caughtUp.items, caughtUp.nextCursor], [[], null]);
assert.equal((await call(thread, { session: second })).data.lastMessage.id, after);
assert.equal((await call(messages, { session: first })).data.total, initial.total + messageIds.length);

await call(inbox, { session: first, body: { ...startA, recipientId: outsider.user.id }, status: 409 });
const { data: other } = await call(inbox, {
    session: first, body: { ...newMessage("Separate conversation"), recipientId: outsider.user.id }, status: 201,
});
assert.notEqual(other.conversationId, conversationId);
for (const param of ["cursor", "after"]) {
    const { code } = await call(messages + "?" + param + "=" + other.message.id, { session: first, status: 400 });
    assert.equal(code, "INVALID_MESSAGE_CURSOR");
}
const newest = (await call(inbox + "?limit=1", { session: first })).data;
assert.equal(newest.items.length, 1);
assert.ok(newest.nextCursor);
const later = (await call(inbox + "?limit=1&cursor=" + encodeURIComponent(newest.nextCursor), { session: first })).data;
assert.equal(later.items.length, 1);
assert.deepEqual(
    new Set([newest.items[0].id, later.items[0].id]),
    new Set([conversationId, other.conversationId]),
);

const raced = newMessage("Cross-conversation retry race");
const destinations = [
    { path: messages, anchor: after },
    { path: inbox + "/" + other.conversationId + "/messages", anchor: other.message.id },
];
const racedResponses = await Promise.all(destinations.map(({ path }) =>
    call(path, { session: first, body: raced, status: [201, 409] }),
));
assert.deepEqual(racedResponses.map(result => result.success).sort(), [false, true]);
assert.equal(racedResponses.find(result => !result.success).code, "MESSAGE_IDEMPOTENCY_CONFLICT");
const racedHistory = await Promise.all(destinations.map(({ path, anchor }) =>
    call(path + "?after=" + encodeURIComponent(anchor), { session: first }),
));
for (const [index, response] of racedResponses.entries()) {
    assert.deepEqual(racedHistory[index].data.items, response.success ? [response.data] : []);
}
console.log("Messaging API smoke passed with three verified test accounts.");
