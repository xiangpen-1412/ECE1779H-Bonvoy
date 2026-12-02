// Run with a migrated, disposable loopback database:
// DATABASE_URL=postgresql://...@127.0.0.1:5432/bonvoy_features_test node --import tsx tests/group-chat.integration.mjs
// Set BONVOY_PGLITE_TEST=true only when the disposable database uses PGlite's single connection.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, request as httpsRequest } from 'node:https';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const db = new URL(process.env.DATABASE_URL || '');
assert.equal(db.hostname, '127.0.0.1', 'Only a disposable loopback database is allowed.');
assert.ok(db.pathname === '/bonvoy_features_test' || (db.port === '55433' && process.env.JWT_ISSUER === 'bonvoy-local-admin'));
if (process.env.BONVOY_PGLITE_TEST === 'true') {
    const pg = (await import('pg')).default;
    const Pool = pg.Pool;
    pg.Pool = class extends Pool { constructor(options) { super({ ...options, max: 1 }); } };
}
const origin = 'https://bonvoy.example.test';
Object.assign(process.env, {
    FRONTEND_ORIGIN: origin, JWT_ISSUER: origin, JWT_AUDIENCE: 'bonvoy-feature-test', JWT_SECRET_HEX: randomBytes(32).toString('hex'),
    GMAIL_USER: 'no-mail@example.test', GMAIL_CLIENT_ID: 'fixture', GMAIL_CLIENT_SECRET: 'fixture', GMAIL_REFRESH_TOKEN: 'fixture',
    SPACES_ENDPOINT: 'https://nyc3.digitaloceanspaces.com', SPACES_BUCKET: 'bonvoy-fixture', SPACES_REGION: 'nyc3',
    SPACES_ACCESS_KEY_ID: 'fixture', SPACES_SECRET_ACCESS_KEY: 'fixture', ENABLE_PRIVATE_MESSAGING: 'true',
});
globalThis.fetch = async () => { throw new Error('External HTTP is disabled in this test.'); };
const { app } = await import('../src/app.ts');
const { prisma } = await import('../src/lib/prisma.ts');
const { issueAccessToken } = await import('../src/modules/auth/security/access-token.ts');
const tlsDir = await mkdtemp(join(tmpdir(), 'bonvoy-group-test-'));
const users = [], destinations = [];
let server, plain, cert, port, plainPort, checks = 0;
async function traveler(name) {
    const email = name + '-' + randomUUID() + '@example.test';
    const user = await prisma.authUser.create({ data: { email, emailNormalized: email, passwordHash: 'fixture', status: 'ACTIVE', emailVerified: true,
        userProfiles: { create: { firstName: name, lastName: 'Fixture' } } } });
    users.push(user.id);
    const session = await prisma.authSession.create({ data: { userId: user.id, refreshTokenHash: randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 600_000) } });
    return { id: user.id, ...(await issueAccessToken({ userId: user.id, sessionId: session.id })) };
}
function call(path, { user, method = 'GET', body, expected = 200, insecure = false, requestOrigin = origin } = {}) {
    return new Promise((resolve, reject) => {
        const options = { hostname: '127.0.0.1', port: insecure ? plainPort : port, path: '/api/' + path, method, agent: false,
            headers: { Origin: requestOrigin, ...(user && { Authorization: 'Bearer ' + user.accessToken }), ...(body && { 'Content-Type': 'application/json' }) } };
        const receive = response => {
            let text = '';
            response.on('data', chunk => { text += chunk; });
            response.on('end', () => {
                try {
                    const result = JSON.parse(text);
                    assert.equal(response.statusCode, expected, method + ' ' + path + ': ' + result.code);
                    if (expected < 400) assert.match(response.headers['cache-control'] ?? '', /no-store/);
                    checks++;
                    resolve(result.data);
                } catch (error) { reject(error); }
            });
        };
        const req = insecure ? httpRequest(options, receive) : httpsRequest({ ...options, ca: cert, servername: 'localhost' }, receive);
        req.setTimeout(10_000, () => req.destroy(new Error('Fixture request timed out.')));
        req.on('error', reject);
        req.end(body ? JSON.stringify(body) : undefined);
    });
}
try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
        '-keyout', join(tlsDir, 'key.pem'), '-out', join(tlsDir, 'cert.pem')], { stdio: 'ignore' });
    cert = await readFile(join(tlsDir, 'cert.pem'));
    server = createServer({ key: await readFile(join(tlsDir, 'key.pem')), cert }, app).listen(0, '127.0.0.1');
    await once(server, 'listening'); port = server.address().port;
    plain = createHttpServer(app).listen(0, '127.0.0.1'); await once(plain, 'listening'); plainPort = plain.address().port;
    const owner = await traveler('Owner'), member = await traveler('Member'), outsider = await traveler('Outsider');
    const group = await call('circles/groups', { user: owner, method: 'POST', body: { name: 'Local group chat fixture' }, expected: 201 });
    const path = 'circles/groups/' + group.id;
    const messages = 'conversations/groups/' + group.id + '/messages';
    const input = { body: 'Meet at the station 🧳\nAt nine.', clientMessageId: randomUUID() };
    await call(messages, { expected: 401 });
    await call(messages, { user: owner, insecure: true, expected: 404 });
    delete process.env.ENABLE_PRIVATE_MESSAGING;
    await call(messages, { user: owner, expected: 404 });
    process.env.ENABLE_PRIVATE_MESSAGING = 'true';
    await call(messages, { user: outsider, expected: 404 });
    await call(messages, { user: outsider, method: 'POST', body: input, expected: 404 });
    await call(messages, { user: owner, method: 'POST', body: input, requestOrigin: 'https://untrusted.example', expected: 403 });
    for (const body of ['', '   ', 'a'.repeat(2001), '\u0000', '\ud800']) {
        await call(messages, { user: owner, method: 'POST', body: { ...input, body }, expected: 400 });
    }
    assert.deepEqual((await call(messages, { user: owner })).items, []);
    const sent = await call(messages, { user: owner, method: 'POST', body: input, expected: 201 });
    const retry = await call(messages, { user: owner, method: 'POST', body: input, expected: 201 });
    assert.equal(retry.id, sent.id);
    await call(messages, { user: owner, method: 'POST', body: { ...input, body: 'Changed' }, expected: 409 });
    await call('circles/friends/' + member.id + '/request', { user: owner, method: 'PUT' });
    await call('circles/friends/' + owner.id + '/accept', { user: member, method: 'PUT' });
    await call(path + '/members/' + member.id, { user: owner, method: 'PUT' });
    assert.equal((await call(messages, { user: member })).items[0].body, input.body);
    assert.equal((await call(messages, { user: member })).items[0].sender.firstName, 'Owner');
    await call(messages, { user: member, method: 'POST', body: { ...input, clientMessageId: randomUUID(), body: 'See you there!' }, expected: 201 });
    for (let i = 0; i < 50; i++) await call(messages, { user: owner, method: 'POST', body: { body: 'History ' + i, clientMessageId: randomUUID() }, expected: 201 });
    const recent = await call(messages + '?limit=50', { user: member });
    assert.equal(recent.items.length, 50); assert.ok(recent.nextCursor);
    const older = await call(messages + '?cursor=' + recent.nextCursor, { user: member });
    assert.equal(older.items.length, 2); assert.equal(older.nextCursor, null);
    assert.equal(new Set([...recent.items, ...older.items].map(m => m.id)).size, 52);
    assert.equal(older.items[1].id, sent.id);
    await call(messages + '?cursor=' + randomUUID(), { user: member, expected: 400 });
    await call(path + '/members/' + member.id, { user: outsider, method: 'DELETE', expected: 404 });
    await call(path + '/members/' + member.id, { user: owner, method: 'DELETE' });
    await call(messages, { user: member, expected: 404 });
    await call(messages, { user: member, method: 'POST', body: input, expected: 404 });
    await call(path + '/members/' + member.id, { user: owner, method: 'PUT' });
    await call(path + '/members/' + member.id, { user: member, method: 'DELETE' });
    await call(messages, { user: member, expected: 404 });
    await call(path, { user: owner, method: 'DELETE' });
    await call(messages, { user: owner, expected: 404 });
    assert.equal(await prisma.travelGroupMessage.count({ where: { groupId: group.id } }), 0);

    // Preview selection uses actual linked photo posts; signing is local with dummy credentials.
    const destination = await prisma.destination.create({ data: { slug: 'preview-' + randomUUID(), name: 'Photo fixture' } });
    const other = await prisma.destination.create({ data: { slug: 'empty-' + randomUUID(), name: 'Empty fixture' } });
    destinations.push(destination.id, other.id);
    const previewPath = 'destinations/' + destination.id + '/preview';
    await call(previewPath, { expected: 401 });
    assert.equal((await call(previewPath, { user: owner })).preview, null);
    const common = { authorId: owner.id, destinationId: destination.id, title: 'Preview fixture', content: 'Synthetic photo record', imageMimeType: 'image/jpeg', imageSize: 100 };
    const valid = await prisma.post.create({ data: { ...common, imageKey: 'fixtures/valid.jpg' } });
    await prisma.post.create({ data: { ...common, imageKey: 'fixtures/suspended.jpg', suspendedAt: new Date() } });
    await prisma.post.create({ data: { ...common, imageKey: null, imageMimeType: null, imageSize: null } });
    const disabled = await prisma.post.create({ data: { ...common, authorId: outsider.id, imageKey: 'fixtures/disabled.jpg' } });
    await prisma.authUser.update({ where: { id: outsider.id }, data: { status: 'DISABLED' } });
    for (let i = 0; i < 5; i++) {
        const preview = (await call(previewPath, { user: owner })).preview;
        assert.equal(preview.postId, valid.id); assert.ok(new Date(preview.expiresAt) > new Date());
        assert.equal(new URL(preview.url).pathname, '/fixtures/valid.jpg');
    }
    assert.equal((await call('destinations/' + other.id + '/preview', { user: owner })).preview, null);
    await prisma.post.update({ where: { id: valid.id }, data: { suspendedAt: new Date() } });
    assert.equal((await call(previewPath, { user: owner })).preview, null);
    await prisma.post.update({ where: { id: disabled.id }, data: { destinationId: other.id } });
    await call('destinations/' + randomUUID() + '/preview', { user: owner, expected: 404 });
    console.log(`PASS: ${checks} HTTP checks: group membership, persistence, pagination, retries, TLS/origin gates, leave/delete, and destination photo selection.`);
} finally {
    for (const active of [server, plain]) if (active) await new Promise(resolve => active.close(resolve));
    await prisma.post.deleteMany({ where: { authorId: { in: users } } });
    await prisma.authUser.deleteMany({ where: { id: { in: users } } });
    await prisma.destination.deleteMany({ where: { id: { in: destinations } } });
    await prisma.$disconnect();
    await rm(tlsDir, { recursive: true, force: true });
}
