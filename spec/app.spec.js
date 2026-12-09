// Runs the real HTTP app on a random port against a temporary SQLite file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A private directory per run, so no other process can pre-create the database file.
const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-manager-app-'));
const dbPath = path.join(dbDir, 'app.db');
process.env.SQLITE_DB_LOCATION = dbPath;

const db = require('../src/persistence');
const { createApp } = require('../src/app');

let server;
let base;

beforeAll(async () => {
    await db.init();
    server = createApp().listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.teardown();
    fs.rmSync(dbDir, { recursive: true, force: true });
});

const json = (method, url, body) =>
    fetch(base + url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });

test('health reports ok', async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
});

test('a task can be created, completed, listed and deleted', async () => {
    const created = await json('POST', '/items', { name: 'buy milk' });
    expect(created.status).toBe(200);
    const item = await created.json();
    expect(item).toMatchObject({ name: 'buy milk', completed: false });

    const updated = await json('PUT', `/items/${item.id}`, { name: 'buy milk', completed: true });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ ...item, completed: true });

    const list = await (await fetch(`${base}/items`)).json();
    expect(list).toContainEqual({ ...item, completed: true });

    expect((await fetch(`${base}/items/${item.id}`, { method: 'DELETE' })).status).toBe(200);
});

test('invalid input gets a JSON 400 with no stack trace', async () => {
    const noName = await json('POST', '/items', {});
    expect(noName.status).toBe(400);
    expect(await noName.json()).toEqual({ error: expect.stringMatching(/name must be/) });

    const badJson = await json('POST', '/items', '{bad');
    expect(badJson.status).toBe(400);
    const body = await badJson.json();
    expect(body).toEqual({ error: 'request body must be valid JSON' });
    expect(JSON.stringify(body)).not.toMatch(/at JSON|node_modules/);
});

test('updating an unknown id answers 404', async () => {
    const res = await json('PUT', '/items/does-not-exist', { name: 'x', completed: false });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'item not found' });
});

test('an unknown route answers JSON 404', async () => {
    const res = await fetch(`${base}/no-such-route`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/json/);
});

test('the x-powered-by header is not sent', async () => {
    const res = await fetch(`${base}/health`);
    expect(res.headers.get('x-powered-by')).toBeNull();
});
