import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { createServer as createTlsServer, request as tlsRequest } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const databaseUrl = process.env.MESSAGING_SMOKE_DATABASE_URL;
assert.match(databaseUrl ?? "", /^postgres(?:ql)?:\/\/[^/?#@]+@127\.0\.0\.1:\d+\/bonvoy_messaging_smoke$/,
    "Use a migrated disposable bonvoy_messaging_smoke PostgreSQL database on 127.0.0.1.");

const origin = "https://bonvoy.example.test";
const inbox = "/api/conversations";
Object.assign(process.env, {
    DATABASE_URL: databaseUrl,
    FRONTEND_ORIGIN: origin,
    JWT_ISSUER: origin,
    JWT_AUDIENCE: "bonvoy-messaging-smoke",
    JWT_SECRET_HEX: randomBytes(32).toString("hex"),
    GMAIL_USER: "no-mail@example.test",
    GMAIL_CLIENT_ID: "unused-fixture",
    GMAIL_CLIENT_SECRET: "unused-fixture",
    GMAIL_REFRESH_TOKEN: "unused-fixture",
});
delete process.env.ENABLE_PRIVATE_MESSAGING;
globalThis.fetch = async () => {
    throw new Error("External HTTP is disabled during the messaging smoke test.");
};

const { app } = await import("../src/app.ts");
const { httpConfig } = await import("../src/config/http.ts");
const { prisma } = await import("../src/lib/prisma.ts");
const { issueAccessToken } = await import("../src/modules/auth/security/access-token.ts");
const tlsDirectory = await mkdtemp(join(tmpdir(), "bonvoy-messaging-tls-"));
const servers = [];
const testUsers = [];

async function serve(server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    servers.push(server);
    return server.address().port;
}

async function traveler(name) {
    const email = name + "-" + randomUUID() + "@example.test";
    const user = await prisma.authUser.create({
        data: { email, emailNormalized: email, passwordHash: "unused-fixture", status: "ACTIVE", emailVerified: true },
    });
    testUsers.push(user.id);
    const session = await prisma.authSession.create({
        data: {
            userId: user.id,
            refreshTokenHash: randomBytes(32).toString("hex"),
            expiresAt: new Date(Date.now() + 60_000),
        },
    });
    const { accessToken } = await issueAccessToken({ userId: user.id, sessionId: session.id });
    return { id: user.id, accessToken };
}

function request(port, path, { cert, token, body, forwardedProto } = {}) {
    return new Promise((resolve, reject) => {
        const headers = { Origin: origin };
        if (token) headers.Authorization = "Bearer " + token;
        if (body) headers["Content-Type"] = "application/json";
        if (forwardedProto) headers["X-Forwarded-Proto"] = forwardedProto;
        const options = { hostname: "127.0.0.1", port, path, headers, method: body ? "POST" : "GET", agent: false };
        const outgoing = (cert ? tlsRequest({ ...options, ca: cert, servername: "localhost" }, receive) : httpRequest(options, receive));
        function receive(response) {
            const chunks = [];
            response.on("data", chunk => chunks.push(chunk));
            response.on("error", reject);
            response.on("end", () => {
                try {
                    resolve({ status: response.statusCode, headers: response.headers, ...JSON.parse(Buffer.concat(chunks).toString("utf8")) });
                } catch (error) {
                    reject(error);
                }
            });
        }
        outgoing.setTimeout(5_000, () => outgoing.destroy(new Error("Messaging fixture request timed out.")));
        outgoing.on("error", reject);
        outgoing.end(body === undefined ? undefined : JSON.stringify(body));
    });
}

function expect(response, status, code) {
    assert.equal(response.status, status, response.code);
    assert.equal(response.code, code);
    return response.data;
}

try {
    const keyPath = join(tlsDirectory, "key.pem");
    const certPath = join(tlsDirectory, "cert.pem");
    await promisify(execFile)("openssl", ["req", "-x509", "-newkey", "rsa:2048",
        "-nodes", "-days", "1", "-subj", "/CN=localhost", "-keyout", keyPath, "-out", certPath]);
    const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
    const plainPort = await serve(createServer(app));
    const tlsPort = await serve(createTlsServer({ key, cert }, app));

    const sender = await traveler("sender");
    const recipient = await traveler("recipient");
    const outsider = await traveler("outsider");
    const send = { body: "Local synthetic message", clientMessageId: randomUUID() };
    const secure = path => request(tlsPort, path, { cert, token: sender.accessToken });
    const availability = inbox + "/availability";
    const withTraveler = recipientId => inbox + "/with/" + recipientId;
    const lookup = withTraveler(recipient.id);

    expect(await secure(availability), 404, "PRIVATE_MESSAGING_UNAVAILABLE");
    expect(await secure(inbox), 404, "PRIVATE_MESSAGING_UNAVAILABLE");

    process.env.ENABLE_PRIVATE_MESSAGING = "true";
    expect(await request(tlsPort, availability, { cert }), 401, "AUTH_TOKEN_MISSING");
    httpConfig.frontendOrigin = "http://bonvoy.example.test";
    expect(await secure(availability), 404, "PRIVATE_MESSAGING_UNAVAILABLE");
    httpConfig.frontendOrigin = origin;
    const capability = await secure(availability);
    assert.deepEqual(expect(capability, 200, "SUCCESS"), { enabled: true });
    assert.match(capability.headers["cache-control"], /private, no-store/);
    expect(await request(tlsPort, lookup, { cert }), 401, "AUTH_TOKEN_MISSING");
    expect(await secure(withTraveler("invalid-id")), 400, "VALIDATION_ERROR");
    assert.deepEqual(expect(await secure(lookup), 200, "SUCCESS"), { conversationId: null });
    assert.deepEqual(expect(await secure(inbox), 200, "SUCCESS").items, []);

    const startBody = { recipientId: recipient.id, ...send };
    const started = await request(tlsPort, inbox, { cert, token: sender.accessToken, body: startBody });
    const { conversationId } = expect(started, 201, "SUCCESS");
    const thread = inbox + "/" + conversationId;
    const messages = thread + "/messages";
    for (const [path, body] of [
        [availability], [inbox], [inbox, startBody], [lookup], [thread], [messages], [messages, send],
    ]) {
        expect(await request(plainPort, path, { token: sender.accessToken, body, forwardedProto: "https" }),
            404, "PRIVATE_MESSAGING_UNAVAILABLE");
    }

    const located = await secure(lookup);
    assert.deepEqual(expect(located, 200, "SUCCESS"), { conversationId });
    assert.match(located.headers["cache-control"], /private, no-store/);
    const reverseLookup = await request(tlsPort, withTraveler(sender.id), { cert, token: recipient.accessToken });
    assert.deepEqual(expect(reverseLookup, 200, "SUCCESS"), { conversationId });
    const outsiderLookup = await request(tlsPort, lookup, { cert, token: outsider.accessToken });
    assert.deepEqual(expect(outsiderLookup, 200, "SUCCESS"), { conversationId: null });

    const received = await request(tlsPort, messages, { cert, token: recipient.accessToken });
    assert.deepEqual(expect(received, 200, "SUCCESS").items.map(message => message.body), [send.body]);
    expect(await request(tlsPort, messages, { cert, token: outsider.accessToken }), 404, "CONVERSATION_NOT_FOUND");
    expect(await request(tlsPort, messages, { cert, token: outsider.accessToken, body: send }),
        404, "CONVERSATION_NOT_FOUND");

    delete process.env.ENABLE_PRIVATE_MESSAGING;
    expect(await secure(messages), 404, "PRIVATE_MESSAGING_UNAVAILABLE");
    console.log("Private messaging smoke passed: default off, real TLS, HTTPS frontend origin, authentication, conversation lookup and participant isolation.");
} finally {
    await Promise.all(servers.map(server => new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    })));
    if (testUsers.length) await prisma.authUser.deleteMany({ where: { id: { in: testUsers } } });
    await prisma.$disconnect();
    await rm(tlsDirectory, { recursive: true, force: true });
}
