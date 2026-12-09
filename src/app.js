const express = require('express');
const path = require('node:path');
const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');

// The HTTP app only. index.js owns the process: database startup, the listener and shutdown.
function createApp() {
    const app = express();
    app.disable('x-powered-by');

    app.use(express.json({ limit: '10kb' }));
    app.use(express.static(path.join(__dirname, 'static')));

    app.get('/health', (_req, res) => {
        res.json({ status: 'ok' });
    });
    app.get('/items', getItems);
    app.post('/items', addItem);
    app.put('/items/:id', updateItem);
    app.delete('/items/:id', deleteItem);

    app.use((_req, res) => {
        res.status(404).send({ error: 'not found' });
    });

    // Client errors keep their message. Anything else is logged on the server and answered with a generic body,
    // so no stack trace reaches the client.
    app.use((err, _req, res, _next) => {
        const status = err.status ?? err.statusCode ?? 500;
        if (status >= 400 && status < 500) {
            const message = err.type === 'entity.parse.failed' ? 'request body must be valid JSON' : err.message;
            return res.status(status).send({ error: message });
        }
        console.error(err);
        res.status(500).send({ error: 'internal server error' });
    });

    return app;
}

module.exports = { createApp };
