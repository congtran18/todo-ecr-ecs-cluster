const db = require('./persistence');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
// ECS gives a task 30 seconds by default between SIGTERM and SIGKILL. Stay well inside that.
const SHUTDOWN_TIMEOUT_MS = 10_000;

let server;

async function start() {
    await db.init();
    server = createApp().listen(PORT, () => console.log(`Listening on port ${PORT}`));
}

async function shutdown(signal) {
    console.log(`${signal} received, shutting down`);
    const force = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
    force.unref();

    // Stop taking requests and let in-flight ones finish, then release the database.
    if (server) await new Promise(resolve => server.close(resolve));
    await db.teardown().catch(() => {});
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start().catch(err => {
    console.error(err);
    process.exit(1);
});
