import assert from 'node:assert/strict';
const db = new URL(process.env.DATABASE_URL || '');
if (db.hostname !== '127.0.0.1' || db.port !== '55433' || process.env.JWT_ISSUER !== 'bonvoy-local-admin') throw new Error('Use only the isolated local admin database.');
const origin = 'http://127.0.0.1:3102';
let count = 0;
async function call(path, { token, cookie, method = 'GET', body, expected = 200, requestOrigin = origin } = {}) {
    const response = await fetch('http://127.0.0.1:4102/api/' + path, { method, headers: {
        Origin: requestOrigin, ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const json = await response.json();
    assert.equal(response.status, expected, `${method} ${path}: ${json.code} ${json.message}`);
    count++;
    return { data: json.data, response, json };
}
const credentials = email => ({ email, password: 'BonvoyLocal2026!' });
const adminLogin = await call('admin/login', { method: 'POST', body: credentials('admin@example.test') });
const cookie = adminLogin.response.headers.get('set-cookie')?.split(';')[0];
assert.ok(cookie);
const user = (await call('auth/login', { method: 'POST', body: credentials('traveler@example.test') })).data;
const token = user.accessToken;
for (const path of ['admin/summary','admin/posts','admin/audit','admin/actions','admin/backups']) await call(path, { expected: 401 });
await call('admin/summary', { token, expected: 401 });
await call('admin/me', { cookie });
const initial = (await call('admin/summary', { cookie })).data;
const post = (await call('posts', { token, method: 'POST', body: { title: 'Local integration verification', content: 'Created only for the local moderation test.', tags: ['city'] }, expected: 201 })).data;
let suspended = false;
try {
    await call(`posts/${post.id}`, { token });
    await call(`posts/${post.id}/bookmark`, { token, method: 'PUT' });
    await call(`posts/${post.id}/like`, { token, method: 'PUT' });
    await call(`admin/posts/${post.id}/status`, { cookie, method: 'PATCH', body: { suspended: true, reason: 'Local test' }, requestOrigin: 'https://untrusted.example', expected: 403 });
    await call(`admin/posts/${post.id}/status`, { cookie, method: 'PATCH', body: { suspended: true, reason: '' }, expected: 400 });
    await call(`admin/posts/${post.id}/status`, { cookie, method: 'PATCH', body: { suspended: true, reason: 'Local integration test' } });
    suspended = true;
    for (const suffix of ['', '/comments', '/like', '/image-url']) await call(`posts/${post.id}${suffix}`, { token, expected: 404 });
    for (const path of ['posts', 'posts?q=Local%20integration', 'user/me/bookmarks']) {
        const result = (await call(path, { token })).data;
        assert.ok(!result.items.some(item => (item.post?.id ?? item.id) === post.id), `${path} leaked suspended post`);
    }
    const during = (await call('admin/summary', { cookie })).data;
    assert.equal(during.suspendedPosts, initial.suspendedPosts + 1);
    assert.equal((await call(`admin/users/${user.user.id}/posts`, { cookie })).data.items.find(item => item.id === post.id).suspensionReason, 'Local integration test');
    await call(`posts/${post.id}`, { token, method: 'PATCH', body: { content: 'Author edits must not lift suspension.' } });
    await call(`posts/${post.id}`, { token, expected: 404 });
    await call(`admin/posts/${post.id}/status`, { cookie, method: 'PATCH', body: { suspended: false, reason: 'Local review complete' } });
    suspended = false;
    await call(`posts/${post.id}`, { token });
    const audit = (await call('admin/audit', { cookie })).data.items.filter(item => item.targetId === post.id);
    assert.deepEqual(audit.map(item => item.action).sort(), ['POST_RESTORED','POST_SUSPENDED']);
    assert.equal(audit[0].actorEmail, 'admin@example.test');
    await call('admin/overview', { cookie });
    await call('admin/requests', { cookie });
    await call('admin/backups', { cookie, expected: 503 });
    await call('admin/logout', { cookie, method: 'POST' });
    await call('admin/me', { cookie, expected: 401 });
    console.log(`PASS: ${count} HTTP checks with real local authentication, authorization, visibility, audit, cloud and request endpoints.`);
} finally {
    if (suspended) await call(`admin/posts/${post.id}/status`, { cookie, method: 'PATCH', body: { suspended: false, reason: 'Local test cleanup' } });
    await call(`posts/${post.id}`, { token, method: 'DELETE' });
}
