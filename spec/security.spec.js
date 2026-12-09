// HTTP-level checks for the hardening in src/app.js: headers, error bodies, body size and rate limiting.
// Runs the real app on random ports against a temporary SQLite file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A private directory per run, so no other process can pre-create the database file.
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-manager-security-'));
const dbPath = path.join(dbDir, 'security.db');
process.env.SQLITE_DB_LOCATION = dbPath;

const db = require('../src/persistence');
const { createApp, trustProxyHops } = require('../src/app');

const listen = app =>
    new Promise(resolve => {
        const server = app.listen(0, '127.0.0.1', () => resolve(server));
    });
const urlOf = server => `http://127.0.0.1:${server.address().port}`;

let server;
let base;

beforeAll(async () => {
    await db.init();
    server = await listen(createApp());
    base = urlOf(server);
});

afterAll(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.teardown();
    fs.rmSync(dbDir, { recursive: true, force: true });
});

describe('TRUST_PROXY_HOPS', () => {
    afterEach(() => {
        delete process.env.TRUST_PROXY_HOPS;
    });

    test('defaults to trusting no proxy', () => {
        expect(trustProxyHops()).toBe(false);
    });

    test('one hop is the ALB in front of the task', () => {
        process.env.TRUST_PROXY_HOPS = '1';
        expect(trustProxyHops()).toBe(1);
    });

    test.each(['-1', '1.5', 'abc'])('%s is rejected at startup', value => {
        process.env.TRUST_PROXY_HOPS = value;
        expect(() => trustProxyHops()).toThrow('TRUST_PROXY_HOPS must be a non-negative integer');
    });

    test('the value reaches Express', () => {
        process.env.TRUST_PROXY_HOPS = '1';
        expect(createApp().get('trust proxy')).toBe(1);
    });
});

test('the page is served under a strict CSP with no framework banner', async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-(inline|eval)/);
    // The site is served over plain HTTP behind the ALB, so the upgrade directive must stay off.
    expect(csp).not.toContain('upgrade-insecure-requests');
    expect(res.headers.get('x-powered-by')).toBeNull();
});

test('an unknown route gets a JSON 404', async () => {
    const res = await fetch(`${base}/no-such-route`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    expect(await res.json()).toEqual({ error: 'not found' });
});

test('malformed JSON is a 400 that names the problem and shows no stack', async () => {
    const res = await fetch(`${base}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"name": ',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'request body must be valid JSON' });
});

test('a body over 10kb is refused before it reaches a handler', async () => {
    const res = await fetch(`${base}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'a'.repeat(11 * 1024) }),
    });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: expect.any(String) });
});

test('the item API answers 429 with JSON once the per-minute limit is spent', async () => {
    // Read at createApp() time, so this app instance gets its own two-request budget.
    process.env.RATE_LIMIT_PER_MINUTE = '2';
    let limited;
    try {
        limited = createApp();
    } finally {
        delete process.env.RATE_LIMIT_PER_MINUTE;
    }
    const limitedServer = await listen(limited);
    try {
        const url = `${urlOf(limitedServer)}/items`;
        const statuses = [];
        for (let i = 0; i < 3; i++) statuses.push((await fetch(url)).status);
        expect(statuses).toEqual([200, 200, 429]);

        const blocked = await fetch(url);
        expect(blocked.status).toBe(429);
        expect(await blocked.json()).toEqual({ error: 'too many requests, try again in a minute' });
    } finally {
        await new Promise(resolve => limitedServer.close(resolve));
    }
});
