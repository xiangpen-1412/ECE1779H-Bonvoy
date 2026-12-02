import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer, request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const databaseUrl = process.env.AUTH_SMOKE_DATABASE_URL;
assert.ok(
    /^postgres(?:ql)?:\/\/[^/?#@]+@127\.0\.0\.1:\d+\/bonvoy_auth_smoke$/.test(databaseUrl ?? ""),
    "Set AUTH_SMOKE_DATABASE_URL to a disposable bonvoy_auth_smoke PostgreSQL database on 127.0.0.1.",
);

const origin = "https://bonvoy.example.test";
const sender = "sender@example.test";
const catchToken = "local-mail-catcher-token";
const fixtureId = randomUUID();
const account = (name) => `${name}-${fixtureId}@example.test`;
const password = "SyntheticBonvoyPassword1";
const fixtureEmails = [];
const messages = [];
let mailFailure;
let mailAttempts = 0;
let sendDelay = 0;

Object.assign(process.env, {
    DATABASE_URL: databaseUrl,
    FRONTEND_ORIGIN: origin,
    BONVOY_BACKEND_TLS_ENABLED: "true",
    BONVOY_PASSWORD_RESET_ENABLED: "true",
    JWT_SECRET_HEX: randomBytes(32).toString("hex"),
    JWT_ISSUER: origin,
    JWT_AUDIENCE: "bonvoy-auth-smoke",
    GMAIL_USER: sender,
    GMAIL_CLIENT_ID: "local-client-id",
    GMAIL_CLIENT_SECRET: "local-client-secret",
    GMAIL_REFRESH_TOKEN: "local-refresh-token",
    MAIL_FROM_NAME: "Bonvoy smoke test",
});

async function start(server, scheme = "http") {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return `${scheme}://127.0.0.1:${server.address().port}`;
}

function stop(server) {
    return new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });
}

function sendJson(response, status, body) {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
}

async function readBody(message) {
    const chunks = [];
    for await (const chunk of message) chunks.push(chunk);
    return Buffer.concat(chunks).toString("utf8");
}

async function createTestCertificate(directory) {
    const config = join(directory, "openssl.cnf");
    const keyPath = join(directory, "key.pem");
    const certPath = join(directory, "cert.pem");
    await writeFile(config, [
        "[req]",
        "distinguished_name = localhost",
        "x509_extensions = extensions",
        "prompt = no",
        "[localhost]",
        "CN = 127.0.0.1",
        "[extensions]",
        "subjectAltName = IP:127.0.0.1",
        "",
    ].join("\n"));
    await promisify(execFile)("openssl", [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
        "-config", config, "-keyout", keyPath, "-out", certPath,
    ]);
    const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
    return { key, cert };
}

const mailCatcher = createServer(async (request, response) => {
    const content = await readBody(request);

    if (request.method !== "POST") return sendJson(response, 405, {});
    if (request.url === "/oauth") {
        mailAttempts += 1;
        const input = new URLSearchParams(content);
        if (input.get("refresh_token") !== "local-refresh-token") return sendJson(response, 400, {});
        if (mailFailure === "oauth") return sendJson(response, 400, { error: "invalid_grant" });
        return sendJson(response, 200, { access_token: catchToken });
    }

    if (request.url === "/send" && request.headers.authorization === `Bearer ${catchToken}`) {
        await delay(sendDelay);
        if (mailFailure === "send") return sendJson(response, 503, { error: "temporarily_unavailable" });
        const { raw } = JSON.parse(content);
        const message = Buffer.from(raw, "base64url").toString("utf8");
        const recipient = message.match(/^To: (.+)$/im)?.[1]?.trim();
        if (!recipient || !fixtureEmails.includes(recipient)) return sendJson(response, 400, {});
        messages.push({ recipient, message });
        return sendJson(response, 200, { id: String(messages.length) });
    }

    return sendJson(response, 404, {});
});

const nativeFetch = globalThis.fetch;
let apiServer;
let plaintextServer;
let prisma;
const testCertificateDir = await mkdtemp(join(tmpdir(), "bonvoy-auth-smoke-tls-"));

try {
    const mailUrl = await start(mailCatcher);
    globalThis.fetch = (input, options) => {
        const destination = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
        if (destination.href === "https://oauth2.googleapis.com/token") {
            return nativeFetch(`${mailUrl}/oauth`, options);
        }
        if (destination.href === `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(sender)}/messages/send`) {
            return nativeFetch(`${mailUrl}/send`, options);
        }
        throw new Error("Unexpected outbound request during the local auth smoke test.");
    };

    const { app } = await import("../src/app.ts");
    ({ prisma } = await import("../src/lib/prisma.ts"));
    const tls = await createTestCertificate(testCertificateDir);
    apiServer = createHttpsServer(tls, app);
    plaintextServer = createServer(app);
    const apiUrl = await start(apiServer, "https");
    const plaintextUrl = await start(plaintextServer);

    async function request(path, body, extraHeaders = {}, method = "POST", baseUrl = apiUrl) {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const sendRequest = baseUrl === apiUrl ? httpsRequest : httpRequest;
        const requestHeaders = { Origin: origin, ...extraHeaders };
        if (requestHeaders.Origin === null) delete requestHeaders.Origin;
        const response = await new Promise((resolve, reject) => {
            const outgoing = sendRequest(`${baseUrl}/api/auth${path}`, {
                method,
                headers: {
                    ...requestHeaders,
                    ...(payload === undefined ? {} : {
                        "Content-Type": "application/json",
                        "Content-Length": Buffer.byteLength(payload),
                    }),
                },
                ...(baseUrl === apiUrl ? { ca: tls.cert, servername: "" } : {}),
                signal: AbortSignal.timeout(10_000),
            }, resolve);
            outgoing.on("error", reject);
            outgoing.end(payload);
        });
        const headers = new Headers(Object.entries(response.headersDistinct)
            .flatMap(([name, values]) => values.map((value) => [name, value])));
        assert.equal(headers.get("cache-control"), "no-store");
        const content = await readBody(response);
        const data = content && headers.get("content-type")?.startsWith("application/json") ? JSON.parse(content) : null;
        return { status: response.statusCode, data, headers };
    }

    function expect(result, status, code, value) {
        assert.equal(result.status, status, `Expected ${status}, got HTTP ${result.status} (${result.data?.code ?? "no code"}).`);
        assert.equal(result.data.code, code);
        if (value) assert.equal(result.data.data?.result, value);
    }

    async function register(email, expectedStatus = 201, expectedCode = "CREATED") {
        fixtureEmails.push(email);
        const result = await request("/register", { email, password, firstName: "Synthetic", lastName: "User" });
        expect(result, expectedStatus, expectedCode);
        return result;
    }

    async function capturedLink(email, path, occurrence = 1) {
        const links = () => messages.filter((entry) => entry.recipient === email)
            .map(({ message }) => {
                const wire = /content-transfer-encoding: quoted-printable/i.test(message)
                    ? message.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
                    : message;
                return wire.match(/https:\/\/[^\s]+/g)?.map((value) => new URL(value)) ?? [];
            })
            .flat()
            .filter((url) => url.pathname === path);
        for (let attempt = 0; attempt < 100; attempt += 1) {
            const captured = links()[occurrence - 1];
            if (captured) {
                assert.equal(captured.origin, origin);
                return captured;
            }
            await delay(20);
        }
        assert.fail(`The local catcher did not receive a ${path} link.`);
    }

    const verificationPath = "/api/auth/verify-email";
    const userGesture = { "Sec-Fetch-User": "?1" };

    function openVerification(link, headers, method = "GET") {
        return request(`/verify-email${link.search}`, undefined, {
            Origin: null,
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Dest": "document",
            ...headers,
        }, method);
    }

    function checkRedirect(response, location) {
        assert.equal(response.status, 303);
        const actual = response.headers.get("location");
        assert.ok(actual && new URL(actual, origin).href === new URL(location, origin).href,
            "Expected a redirect to the correct same-origin verification page.");
    }

    async function assertStillPending(email, link) {
        const user = await prisma.authUser.findUniqueOrThrow({ where: { emailNormalized: email } });
        assert.equal(user.status, "PENDING_VERIFICATION");
        assert.equal(user.emailVerified, false);
        const tokenHash = createHash("sha256").update(link.searchParams.get("token")).digest("hex");
        const token = await prisma.emailVerificationToken.findUniqueOrThrow({ where: { tokenHash } });
        assert.equal(token.consumedAt, null);
    }

    const email = account("verified");
    await register(email);
    const verification = await capturedLink(email, verificationPath);
    assert.ok(/^[A-Za-z0-9_-]{43}$/.test(verification.searchParams.get("token") ?? ""), "Expected an emailed verification token.");
    for (const [method, headers] of [
        ["HEAD", userGesture],
        ["GET", { ...userGesture, "Sec-Purpose": "prefetch" }],
        ["GET", { ...userGesture, Purpose: "prefetch" }],
    ]) {
        const preview = await openVerification(verification, headers, method);
        assert.ok(preview.status >= 200 && preview.status < 400, "Expected a successful preview response.");
        await assertStillPending(email, verification);
    }
    const concurrent = await Promise.all([
        openVerification(verification, userGesture),
        openVerification(verification, userGesture),
    ]);
    for (const response of concurrent) checkRedirect(response, "/verify-email/verified");
    checkRedirect(await openVerification(verification, userGesture), "/verify-email/verified");
    const login = await request("/login", { email, password, rememberMe: true });
    expect(login, 200, "SUCCESS");

    const expiredEmail = account("expired");
    await register(expiredEmail);
    const expiredLink = await capturedLink(expiredEmail, verificationPath);
    const expiredUser = await prisma.authUser.findUniqueOrThrow({ where: { emailNormalized: expiredEmail } });
    await prisma.emailVerificationToken.updateMany({
        where: { userId: expiredUser.id },
        data: { createdAt: new Date(Date.now() - 21 * 60_000), expiresAt: new Date(Date.now() - 60_000) },
    });
    checkRedirect(await openVerification(expiredLink, userGesture), "/verify-email/invalid");
    await assertStillPending(expiredEmail, expiredLink);
    const unknownLink = new URL(verificationPath, origin);
    unknownLink.searchParams.set("token", randomBytes(32).toString("base64url"));
    checkRedirect(await openVerification(unknownLink, userGesture), "/verify-email/invalid");

    mailFailure = "oauth";
    const retryEmail = account("retry");
    await register(retryEmail, 503, "MAIL_DELIVERY_FAILED");
    const pending = await prisma.authUser.findUniqueOrThrow({ where: { emailNormalized: retryEmail } });
    assert.equal(pending.status, "PENDING_VERIFICATION");
    assert.equal(pending.emailVerified, false);
    mailFailure = undefined;

    let sent = messages.length;
    expect(await request("/resend-verification", { email: retryEmail }), 202, "SUCCESS", "VERIFICATION_EMAIL_REQUESTED");
    assert.equal(messages.length, sent, "Resend should observe the 60-second cooldown.");
    await prisma.emailVerificationToken.updateMany({
        where: { userId: pending.id },
        data: { createdAt: new Date(Date.now() - 61_000) },
    });
    expect(await request("/resend-verification", { email: retryEmail }), 202, "SUCCESS", "VERIFICATION_EMAIL_REQUESTED");
    const resent = await capturedLink(retryEmail, verificationPath);
    const browserFallback = await openVerification(resent);
    checkRedirect(browserFallback, `/verify-email#token=${resent.searchParams.get("token")}`);
    await assertStillPending(retryEmail, resent);
    const fallbackUrl = new URL(browserFallback.headers.get("location"), origin);
    const fallbackToken = new URLSearchParams(fallbackUrl.hash.slice(1)).get("token");
    expect(await request("/verify-email", { token: fallbackToken }), 200, "SUCCESS", "EMAIL_VERIFIED");

    sent = messages.length;
    expect(await request("/resend-verification", { email }), 202, "SUCCESS", "VERIFICATION_EMAIL_REQUESTED");
    expect(await request("/resend-verification", { email: account("unknown") }), 202, "SUCCESS", "VERIFICATION_EMAIL_REQUESTED");
    assert.equal(messages.length, sent, "Verified and unknown addresses should receive no verification email.");

    mailFailure = "send";
    const sendFailedEmail = account("send-failure");
    await register(sendFailedEmail, 503, "MAIL_DELIVERY_FAILED");
    mailFailure = undefined;
    console.log("PASS one-click email verification, safe previews, browser fallback, concurrent and repeated clicks, expired and invalid links, and sign-in");
    console.log("PASS registration, resend cooldown, and simulated OAuth and Gmail delivery failures");

    if (!process.argv.includes("--registration-only")) {
        let forgotRequests = 0;
        let resetRequests = 0;
        async function forgot(input, headers, baseUrl) {
            forgotRequests += 1;
            return request("/forgot-password", input, headers, "POST", baseUrl);
        }
        async function reset(input, headers, baseUrl) {
            resetRequests += 1;
            return request("/reset-password", input, headers, "POST", baseUrl);
        }

        function resetToken(link) {
            assert.equal(link.search, "");
            const token = new URLSearchParams(link.hash.slice(1)).get("token");
            assert.ok(/^[A-Za-z0-9_-]{43}$/.test(token ?? ""), "Expected a reset token in the URL fragment.");
            return token;
        }

        function emailResponse(result) {
            expect(result, 202, "SUCCESS", "PASSWORD_RESET_REQUESTED");
            const { timestamp, requestId, ...body } = result.data;
            return body;
        }

        const anotherSession = await request("/login", { email, password, rememberMe: false });
        expect(anotherSession, 200, "SUCCESS");
        const active = await prisma.authUser.findUniqueOrThrow({ where: { emailNormalized: email } });
        await prisma.authUser.update({ where: { id: pending.id }, data: { status: "DISABLED" } });

        async function recoveryAvailable(expected, headers, baseUrl) {
            const result = await request("/password-recovery-status", undefined, headers, "GET", baseUrl);
            expect(result, 200, "SUCCESS");
            assert.deepEqual(result.data.data, { available: expected });
        }

        await recoveryAvailable(true);
        process.env.PASSWORD_RESET_ENABLED = "true";
        process.env.BONVOY_PASSWORD_RESET_ENABLED = "false";
        await recoveryAvailable(false);
        expect(await forgot({ email }), 503, "PASSWORD_RESET_UNAVAILABLE");
        expect(await reset({ token: randomBytes(32).toString("base64url"), password }), 503, "PASSWORD_RESET_UNAVAILABLE");
        process.env.BONVOY_PASSWORD_RESET_ENABLED = "true";

        process.env.BONVOY_BACKEND_TLS_ENABLED = "false";
        await recoveryAvailable(false);
        expect(await forgot({ email }), 503, "PASSWORD_RESET_UNAVAILABLE");
        process.env.BONVOY_BACKEND_TLS_ENABLED = "true";
        await recoveryAvailable(true);

        expect(await forgot({ email }, { Origin: "https://other.example.test" }), 403, "FORBIDDEN");
        expect(await forgot({ email: "invalid" }), 400, "VALIDATION_ERROR");
        expect(await reset({ token: "malformed", password }), 400, "VALIDATION_ERROR");
        expect(await reset({ token: randomBytes(32).toString("base64url"), password: "short" }), 400, "VALIDATION_ERROR");
        const invalid = await reset({ token: randomBytes(32).toString("base64url"), password });
        expect(invalid, 400, "AUTH_PASSWORD_RESET_INVALID");

        const beforeRequests = mailAttempts;
        const forgedTlsHeaders = { "X-Forwarded-Proto": "https", Forwarded: "proto=https" };
        await recoveryAvailable(false, forgedTlsHeaders, plaintextUrl);
        expect(await forgot({ email }, forgedTlsHeaders, plaintextUrl), 503, "PASSWORD_RESET_UNAVAILABLE");
        assert.equal(await prisma.passwordResetToken.count({ where: { userId: active.id } }), 0);
        assert.equal(mailAttempts, beforeRequests, "A plaintext recovery request must not start a delivery.");

        const missing = emailResponse(await forgot({ email: account("unknown") }));
        assert.deepEqual(emailResponse(await forgot({ email: retryEmail })), missing);
        assert.deepEqual(emailResponse(await forgot({ email: sendFailedEmail })), missing);
        assert.equal(mailAttempts, beforeRequests, "Ineligible addresses must not start a delivery.");

        await prisma.authUser.update({ where: { id: pending.id }, data: { status: "ACTIVE" } });
        mailFailure = "oauth";
        assert.deepEqual(emailResponse(await forgot({ email: retryEmail })), missing);
        for (let attempt = 0; mailAttempts === beforeRequests && attempt < 50; attempt += 1) await delay(20);
        assert.equal(mailAttempts, beforeRequests + 1, "An eligible reset request should reach the local OAuth catcher.");
        mailFailure = undefined;

        sendDelay = 700;
        sent = messages.length;
        const firstRequest = await forgot({ email: ` ${email.toUpperCase()} ` }, { Host: "other.example.test" });
        assert.deepEqual(emailResponse(firstRequest), missing);
        assert.equal(messages.length, sent, "The API response must not wait for Gmail to accept mail.");
        const expiredToken = resetToken(await capturedLink(email, "/reset-password"));
        sendDelay = 0;

        const first = await prisma.passwordResetToken.findFirstOrThrow({ where: { userId: active.id } });
        const expiredHash = createHash("sha256").update(expiredToken).digest("hex");
        assert.ok(first.tokenHash === expiredHash, "Only the reset token hash should be persisted.");
        assert.equal(first.expiresAt.getTime() - first.createdAt.getTime(), 20 * 60_000);

        const insecureReset = await reset({ token: expiredToken, password: "PlaintextMustNotRotate1" }, forgedTlsHeaders, plaintextUrl);
        expect(insecureReset, 503, "PASSWORD_RESET_UNAVAILABLE");
        const unchangedAccount = await prisma.authUser.findUniqueOrThrow({ where: { id: active.id } });
        assert.ok(unchangedAccount.passwordHash === active.passwordHash, "Plaintext reset must not change the password.");
        const unclaimed = await prisma.passwordResetToken.findUniqueOrThrow({ where: { id: first.id } });
        assert.equal(unclaimed.consumedAt, null);
        assert.equal(await prisma.authSession.count({ where: { userId: active.id, revokedAt: null } }), 2);

        sent = messages.length;
        assert.deepEqual(emailResponse(await forgot({ email })), missing);
        assert.equal(messages.length, sent, "The cooldown must suppress another reset email.");
        assert.equal(await prisma.passwordResetToken.count({ where: { userId: active.id } }), 1);

        const ago = (ms) => new Date(Date.now() - ms);
        await prisma.passwordResetToken.update({
            where: { id: first.id },
            data: { createdAt: ago(21 * 60_000), expiresAt: ago(60_000) },
        });
        const expired = await reset({ token: expiredToken, password });
        expect(expired, 400, "AUTH_PASSWORD_RESET_INVALID");
        assert.equal(expired.data.message, invalid.data.message);

        assert.deepEqual(emailResponse(await forgot({ email })), missing);
        const secondToken = resetToken(await capturedLink(email, "/reset-password", 2));
        const secondHash = createHash("sha256").update(secondToken).digest("hex");
        await prisma.passwordResetToken.update({ where: { tokenHash: secondHash }, data: { createdAt: ago(61_000) } });
        assert.deepEqual(emailResponse(await forgot({ email })), missing);
        const thirdToken = resetToken(await capturedLink(email, "/reset-password", 3));
        assert.ok(thirdToken !== secondToken, "Distinct recovery requests require distinct tokens.");
        const thirdHash = createHash("sha256").update(thirdToken).digest("hex");
        await prisma.passwordResetToken.update({ where: { tokenHash: thirdHash }, data: { createdAt: ago(61_000) } });

        sent = messages.length;
        assert.deepEqual(emailResponse(await forgot({ email })), missing);
        assert.equal(messages.length, sent, "The hourly cap must suppress a fourth reset email.");
        assert.equal(await prisma.passwordResetToken.count({ where: { userId: active.id } }), 3);

        const newPasswords = ["SyntheticBonvoyPassword2", "SyntheticBonvoyPassword3"];
        const outcomes = await Promise.all([
            reset({ token: secondToken, password: newPasswords[0] }),
            reset({ token: thirdToken, password: newPasswords[1] }),
        ]);
        const winner = outcomes.findIndex((item) => item.status === 200);
        assert.ok(winner >= 0, `Exactly one reset should succeed, got HTTP ${outcomes.map((item) => item.status).join(" and ")}.`);
        const changed = outcomes[winner];
        const rejected = outcomes[1 - winner];
        expect(changed, 200, "SUCCESS", "PASSWORD_RESET");
        expect(rejected, 400, "AUTH_PASSWORD_RESET_INVALID");
        assert.equal(rejected.data.message, invalid.data.message);
        const clearedCookie = changed.headers.get("set-cookie");
        assert.ok(clearedCookie?.startsWith("refresh_token=;"), "Successful reset must clear the refresh cookie.");
        assert.ok(/(?:^|;\s*)Secure(?:;|$)/i.test(clearedCookie), "The cookie clear must carry the Secure attribute.");
        assert.deepEqual(changed.data.data, { result: "PASSWORD_RESET" });
        const replay = await reset({ token: [secondToken, thirdToken][winner], password });
        expect(replay, 400, "AUTH_PASSWORD_RESET_INVALID");
        assert.equal(replay.data.message, invalid.data.message);
        assert.equal(await prisma.passwordResetToken.count({ where: { userId: active.id, consumedAt: null } }), 0);

        for (const session of [login, anotherSession]) {
            const accessToken = session.data.data.accessToken;
            const cookieHeader = session.headers.get("set-cookie");
            assert.ok(/(?:^|;\s*)Secure(?:;|$)/i.test(cookieHeader ?? ""), "HTTPS sign-in must create a Secure refresh cookie.");
            const refreshCookie = cookieHeader?.split(";", 1)[0];
            assert.ok(accessToken && refreshCookie, "Verified sign-in should create an access token and refresh cookie.");
            expect(await request("/me", undefined, { Authorization: `Bearer ${accessToken}` }, "GET"), 401, "AUTH_SESSION_EXPIRED");
            expect(await request("/token/refresh", undefined, { Cookie: refreshCookie }), 401, "AUTH_REFRESH_TOKEN_REVOKED");
        }
        expect(await request("/login", { email, password }), 401, "AUTH_INVALID_CREDENTIALS");
        expect(await request("/login", { email, password: newPasswords[winner] }), 200, "SUCCESS");
        const updated = await prisma.authUser.findUniqueOrThrow({ where: { id: active.id } });
        assert.ok(updated.passwordChangedAt instanceof Date);

        while (forgotRequests < 20) {
            assert.deepEqual(emailResponse(await forgot({ email: account("unknown") })), missing);
        }
        expect(await forgot({ email }), 429, "AUTH_RATE_LIMITED");
        while (resetRequests < 20) {
            expect(await reset({ token: randomBytes(32).toString("base64url"), password }), 400, "AUTH_PASSWORD_RESET_INVALID");
        }
        expect(await reset({ token: randomBytes(32).toString("base64url"), password }), 429, "AUTH_RATE_LIMITED");

        console.log("PASS HTTPS recovery, plaintext rejection, response parity, trusted link, expiry, rate limits, concurrent reset, and session revocation");
    }
} finally {
    // Keep the outbound guard active through shutdown so pending sends stay local.
    if (apiServer?.listening) await stop(apiServer);
    if (plaintextServer?.listening) await stop(plaintextServer);
    if (mailCatcher.listening) await stop(mailCatcher);
    await rm(testCertificateDir, { recursive: true, force: true });
    if (prisma) {
        await prisma.authUser.deleteMany({ where: { emailNormalized: { in: fixtureEmails } } });
        await prisma.$disconnect();
    }
}
