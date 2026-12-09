const waitPort = require('wait-port');
const fs = require('node:fs');
const mysql = require('mysql2');

// Docker and Kubernetes secret files usually end with a newline, so trim every value read from a file.
const fromFile = file => fs.readFileSync(file, 'utf8').trim();

const {
    MYSQL_HOST: HOST,
    MYSQL_HOST_FILE: HOST_FILE,
    MYSQL_USER: USER,
    MYSQL_USER_FILE: USER_FILE,
    MYSQL_PASSWORD: PASSWORD,
    MYSQL_PASSWORD_FILE: PASSWORD_FILE,
    MYSQL_DB: DB,
    MYSQL_DB_FILE: DB_FILE,
    MYSQL_SSL_CA_FILE: SSL_CA_FILE,
} = process.env;

let pool;

// TLS is on whenever MYSQL_SSL_CA_FILE is set. The server certificate is checked against that CA bundle, and the
// connection is refused if the check fails. RDS publishes its bundle, and the image ships a copy of it.
function buildPoolOptions(env = process.env) {
    const caFile = env.MYSQL_SSL_CA_FILE;
    return {
        connectionLimit: 5,
        host: env.MYSQL_HOST,
        user: env.MYSQL_USER,
        password: env.MYSQL_PASSWORD,
        database: env.MYSQL_DB,
        ...(caFile ? { ssl: { ca: fs.readFileSync(caFile), rejectUnauthorized: true } } : {}),
    };
}

async function init() {
    const host = HOST_FILE ? fromFile(HOST_FILE) : HOST;
    const user = USER_FILE ? fromFile(USER_FILE) : USER;
    const password = PASSWORD_FILE ? fromFile(PASSWORD_FILE) : PASSWORD;
    const database = DB_FILE ? fromFile(DB_FILE) : DB;

    await waitPort({ host, port: 3306, timeout: 15000 });

    pool = mysql.createPool({
        ...buildPoolOptions({
            MYSQL_HOST: host,
            MYSQL_USER: user,
            MYSQL_PASSWORD: password,
            MYSQL_DB: database,
            MYSQL_SSL_CA_FILE: SSL_CA_FILE,
        }),
    });

    await pool.promise().query('CREATE TABLE IF NOT EXISTS todo_items (id varchar(36), name varchar(255), completed boolean)');
    console.log(`Connected to mysql db at host ${host}${SSL_CA_FILE ? ' over TLS' : ''}`);
}

async function teardown() {
    await pool.promise().end();
}

const toItem = row => ({ ...row, completed: row.completed === 1 });

async function getItems() {
    const [rows] = await pool.promise().query('SELECT * FROM todo_items');
    return rows.map(toItem);
}

async function getItem(id) {
    const [rows] = await pool.promise().query('SELECT * FROM todo_items WHERE id=?', [id]);
    return rows[0] && toItem(rows[0]);
}

async function storeItem(item) {
    await pool
        .promise()
        .query('INSERT INTO todo_items (id, name, completed) VALUES (?, ?, ?)', [
            item.id,
            item.name ?? null,
            item.completed ? 1 : 0,
        ]);
}

// Resolves to true when a row changed, false when no item has this id.
async function updateItem(id, item) {
    const [result] = await pool
        .promise()
        .query('UPDATE todo_items SET name=?, completed=? WHERE id=?', [
            item.name ?? null,
            item.completed ? 1 : 0,
            id,
        ]);
    return result.affectedRows > 0;
}

async function removeItem(id) {
    await pool.promise().query('DELETE FROM todo_items WHERE id = ?', [id]);
}

module.exports = {
    init,
    teardown,
    getItems,
    getItem,
    storeItem,
    updateItem,
    removeItem,
    buildPoolOptions,
};
