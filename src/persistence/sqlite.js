const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

// The table and default path keep their original names so existing data still loads.
const location = process.env.SQLITE_DB_LOCATION || '/etc/todos/todo.db';

let db;

async function init() {
    fs.mkdirSync(path.dirname(location), { recursive: true });
    db = new DatabaseSync(location);
    db.exec('CREATE TABLE IF NOT EXISTS todo_items (id varchar(36), name varchar(255), completed boolean)');

    if (process.env.NODE_ENV !== 'test') console.log(`Using sqlite database at ${location}`);
}

async function teardown() {
    db.close();
}

const toItem = row => ({ ...row, completed: row.completed === 1 });

async function getItems() {
    return db.prepare('SELECT * FROM todo_items').all().map(toItem);
}

async function getItem(id) {
    const row = db.prepare('SELECT * FROM todo_items WHERE id=?').get(id);
    return row && toItem(row);
}

async function storeItem(item) {
    db.prepare('INSERT INTO todo_items (id, name, completed) VALUES (?, ?, ?)').run(
        item.id,
        item.name ?? null,
        item.completed ? 1 : 0,
    );
}

// Resolves to true when a row changed, false when no item has this id.
async function updateItem(id, item) {
    const { changes } = db.prepare('UPDATE todo_items SET name=?, completed=? WHERE id = ?').run(
        item.name ?? null,
        item.completed ? 1 : 0,
        id,
    );
    return changes > 0;
}

async function removeItem(id) {
    db.prepare('DELETE FROM todo_items WHERE id = ?').run(id);
}

module.exports = {
    init,
    teardown,
    getItems,
    getItem,
    storeItem,
    updateItem,
    removeItem,
};
