// Run against an isolated HTTPS API with four active, email-verified .test accounts.
// Set SMOKE_API_URL, FRONTEND_URL and SMOKE_ACCOUNTS_FILE (a JSON array of {email, password}).
// If the fixture uses a private certificate, set NODE_EXTRA_CA_CERTS to its CA certificate.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, "0", "Keep TLS certificate verification enabled.");
const api = loopbackOrigin(process.env.SMOKE_API_URL);
const frontend = loopbackOrigin(process.env.FRONTEND_URL);
const accountsFile = process.env.SMOKE_ACCOUNTS_FILE;
assert.ok(accountsFile, "Set SMOKE_ACCOUNTS_FILE to the verified test account fixture.");
const accounts = JSON.parse(await readFile(accountsFile, "utf8"));
assert.ok(Array.isArray(accounts) && accounts.length === 4, "Supply four verified test accounts.");
for (const account of accounts) {
    assert.ok(
        typeof account?.email === "string" && /^[^@\s]+@[^@\s]+\.test$/i.test(account.email)
        && typeof account.password === "string" && account.password.length > 0,
        "Each account needs a .test address and a password.",
    );
}
assert.equal(new Set(accounts.map(account => account.email.toLowerCase())).size, 4, "Supply distinct test accounts.");

const circles = "/api/circles";
const chats = "/api/conversations/groups";
const userId = session => session.user.id;
const newMessage = body => ({ body, clientMessageId: randomUUID() });
const publicSender = ({ user }) => ({ id: user.id, firstName: user.firstName, lastName: user.lastName });
const friendPath = session => circles + "/friends/" + userId(session);

function loopbackOrigin(value) {
    const url = new URL(value);
    assert.ok(
        url.protocol === "https:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash,
        "Use an HTTPS loopback origin for the group messaging smoke test.",
    );
    return url.origin;
}

async function call(path, { session, method = "GET", body, status = 200, origin = frontend } = {}) {
    const headers = { Origin: origin };
    if (session) headers.Authorization = "Bearer " + session.accessToken;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(new URL(path, api), {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    const label = method + " " + path;
    assert.equal(response.status, status, label);
    const payload = await response.json();
    assert.equal(payload.success, response.ok, label);
    if (path.startsWith(chats)) {
        const json = JSON.stringify(payload).toLowerCase();
        assert.ok(!/"[^"]*email[^"]*"\s*:/.test(json), label + " exposed an email field");
        for (const account of accounts) {
            assert.ok(!json.includes(account.email.toLowerCase()), label + " exposed an account address");
        }
        if (session) assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/i, label);
    }
    return payload;
}

async function signIn({ email, password }) {
    const { data } = await call("/api/auth/login", { method: "POST", body: { email, password } });
    assert.equal(data.user.emailVerified, true);
    assert.equal(data.user.status, "ACTIVE");
    assert.ok(data.accessToken, "Expected a verified synthetic session.");
    return data;
}

async function inaccessible(path, missing, session, anchor, outgoing) {
    for (const [suffix, method, body] of [
        ["", "GET"],
        ["/messages", "GET"],
        ["/messages?after=" + anchor, "GET"],
        ["/messages?cursor=" + anchor, "GET"],
        ["/messages", "POST", outgoing],
    ]) {
        const [denied, absent] = await Promise.all([
            call(path + suffix, { session, method, body, status: 404 }),
            call(missing + suffix, { session, method, body, status: 404 }),
        ]);
        assert.deepEqual(
            [denied.code, denied.message, denied.data],
            [absent.code, absent.message, absent.data],
            "The response must not reveal an inaccessible group.",
        );
    }
}

const [owner, first, second, outsider] = await Promise.all(accounts.map(signIn));
const createdFriendships = [];
let groupPath;
try {
    for (const member of [first, second]) {
        const { data: existing } = await call(friendPath(member), { session: owner });
        if (existing.state === "accepted") continue;
        assert.equal(existing.state, "none", "Use dedicated test accounts without pending requests.");
        createdFriendships.push(member);
        const { data: requested } = await call(friendPath(member) + "/request", { session: owner, method: "PUT" });
        assert.equal(requested.state, "outgoing");
        const { data: accepted } = await call(friendPath(owner) + "/accept", { session: member, method: "PUT" });
        assert.equal(accepted.state, "accepted");
    }

    const name = "Group chat smoke " + randomUUID();
    const { data: group } = await call(circles + "/groups", {
        session: owner, method: "POST", body: { name }, status: 201,
    });
    groupPath = circles + "/groups/" + group.id;
    const memberPath = session => groupPath + "/members/" + userId(session);
    for (const member of [first, second]) await call(memberPath(member), { session: owner, method: "PUT" });

    const thread = chats + "/" + group.id;
    const messages = thread + "/messages";
    const missing = chats + "/" + randomUUID();
    await call(thread, { status: 401 });
    await call(messages, { method: "POST", body: newMessage("Anonymous"), status: 401 });
    const participants = [owner, first, second];
    for (const session of participants) {
        const { data: detail } = await call(thread, { session });
        assert.deepEqual(detail, { id: group.id, name });
        const { data: history } = await call(messages, { session });
        assert.deepEqual(history, { items: [], nextCursor: null, total: 0 });
    }

    const text = newMessage("Group trail notes <b>stay literal</b>\nSecond line & ☀");
    const [created, duplicate] = await Promise.all([text, text].map(body =>
        call(messages, { session: owner, method: "POST", body, status: 201 }),
    ));
    const sent = created.data;
    assert.deepEqual(duplicate.data, sent);
    assert.deepEqual(sent.sender, publicSender(owner));
    assert.equal(sent.senderId, userId(owner));
    assert.equal(sent.body, text.body);
    await call(messages, { session: owner, method: "POST", body: { ...text, body: "Changed" }, status: 409 });
    await call(messages, {
        session: first, method: "POST", body: { ...newMessage("Forged"), senderId: userId(owner) }, status: 400,
    });
    const wrongOrigin = new URL(frontend);
    wrongOrigin.port = wrongOrigin.port === "1" ? "2" : "1";
    await call(messages, {
        session: first, method: "POST", body: newMessage("Wrong origin"), origin: wrongOrigin.origin, status: 403,
    });
    for (const session of participants) {
        const { data: history } = await call(messages, { session });
        assert.deepEqual(history, { items: [sent], nextCursor: null, total: 1 });
    }
    await inaccessible(thread, missing, outsider, sent.id, newMessage("Outsider"));

    const reply = newMessage("Reply from the first member");
    const { data: firstReply } = await call(messages, { session: first, method: "POST", body: reply, status: 201 });
    const { data: secondReply } = await call(messages, {
        session: second, method: "POST", body: newMessage("Reply from the second member"), status: 201,
    });
    assert.deepEqual(firstReply.sender, publicSender(first));
    assert.deepEqual(secondReply.sender, publicSender(second));
    assert.equal(firstReply.senderId, userId(first));
    assert.equal(secondReply.senderId, userId(second));

    const { data: next } = await call(messages + "?limit=1&after=" + sent.id, { session: owner });
    assert.deepEqual(next, { items: [firstReply], nextCursor: firstReply.id, total: 3 });
    const { data: rest } = await call(messages + "?limit=1&after=" + next.nextCursor, { session: owner });
    assert.deepEqual(rest, { items: [secondReply], nextCursor: null, total: 3 });
    const { data: latest } = await call(messages + "?limit=1", { session: second });
    assert.deepEqual(latest, { items: [secondReply], nextCursor: secondReply.id, total: 3 });
    const { data: older } = await call(messages + "?limit=1&cursor=" + latest.nextCursor, { session: second });
    assert.deepEqual(older, { items: [firstReply], nextCursor: firstReply.id, total: 3 });

    await call(memberPath(first), { session: owner, method: "DELETE" });
    await inaccessible(thread, missing, first, sent.id, newMessage("Removed member"));
    await call(messages, { session: first, method: "POST", body: reply, status: 404 });
    const { data: survivors } = await call(messages, { session: second });
    assert.deepEqual(survivors, { items: [secondReply, firstReply, sent], nextCursor: null, total: 3 });
} finally {
    if (groupPath) await call(groupPath, { session: owner, method: "DELETE" });
    for (const member of createdFriendships) {
        await call(friendPath(member) + "/request", { session: owner, method: "DELETE" });
        await call(friendPath(member), { session: owner, method: "DELETE" });
    }
}

console.log("Group messaging API smoke passed with four verified test accounts over HTTPS.");
