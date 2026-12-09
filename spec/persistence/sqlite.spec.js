const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A private directory per run, so no other process can pre-create the database file.
const testDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-manager-test-'));
const testDbPath = path.join(testDbDir, 'test.db');
process.env.SQLITE_DB_LOCATION = testDbPath;

const db = require('../../src/persistence/sqlite');

const ITEM = {
    id: '7aef3d7c-d301-4846-8358-2a91ec9d6be3',
    name: 'Test',
    completed: false,
};

beforeEach(async () => {
    if (fs.existsSync(testDbPath)) {
        fs.unlinkSync(testDbPath);
    }
});

afterAll(() => {
    fs.rmSync(testDbDir, { recursive: true, force: true });
});

afterEach(async () => {
    await db.teardown().catch(() => {});
    if (fs.existsSync(testDbPath)) {
        fs.unlinkSync(testDbPath);
    }
});

test('it initializes correctly', async () => {
    await db.init();
});

test('it can store and retrieve items', async () => {
    await db.init();
    await db.storeItem(ITEM);

    const items = await db.getItems();
    expect(items.length).toBe(1);
    expect(items[0]).toEqual(ITEM);
});

test('it can update an existing item', async () => {
    await db.init();

    const initialItems = await db.getItems();
    expect(initialItems.length).toBe(0);

    await db.storeItem(ITEM);
    await db.updateItem(ITEM.id, Object.assign({}, ITEM, { completed: !ITEM.completed }));

    const items = await db.getItems();
    expect(items.length).toBe(1);
    expect(items[0].completed).toBe(!ITEM.completed);
});

test('it can remove an existing item', async () => {
    await db.init();
    await db.storeItem(ITEM);
    await db.removeItem(ITEM.id);

    const items = await db.getItems();
    expect(items.length).toBe(0);
});

test('it can get a single item', async () => {
    await db.init();
    await db.storeItem(ITEM);

    const item = await db.getItem(ITEM.id);
    expect(item).toEqual(ITEM);
});

test('it stores a nameless item as NULL instead of failing the bind', async () => {
    await db.init();
    await db.storeItem({ id: 'no-name', completed: false });

    const item = await db.getItem('no-name');
    expect(item).toEqual({ id: 'no-name', name: null, completed: false });
});

test('it returns undefined for an unknown id', async () => {
    await db.init();
    expect(await db.getItem('missing')).toBeUndefined();
});

test('updateItem reports whether an item was found', async () => {
    await db.init();
    await db.storeItem(ITEM);

    expect(await db.updateItem(ITEM.id, { name: 'renamed', completed: true })).toBe(true);
    expect(await db.updateItem('missing-id', { name: 'x', completed: false })).toBe(false);
});
