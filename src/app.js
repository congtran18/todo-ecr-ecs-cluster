const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('node:path');
const getItems = require('./routes/getItems');
const addItem = require('./routes/addItem');
const updateItem = require('./routes/updateItem');
const deleteItem = require('./routes/deleteItem');

// Hops of proxy in front of the app. ALB is one hop. Zero means connections come straight from the client.
// Without this, every client behind the load balancer shares one IP for rate limiting.
function trustProxyHops() {
    const hops = Number(process.env.TRUST_PROXY_HOPS || 0);
    if (!Number.isInteger(hops) || hops < 0) throw new Error('TRUST_PROXY_HOPS must be a non-negative integer');
    return hops > 0 ? hops : false;
}

// The HTTP app only. index.js owns the process: database startup, the listener and shutdown.
function createApp() {
    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', trustProxyHops());

    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: {
                    defaultSrc: ["'self'"],
                    scriptSrc: ["'self'"],
                    styleSrc: ["'self'"],
                    fontSrc: ["'self'"],
                    imgSrc: ["'self'", 'data:'],
                    connectSrc: ["'self'"],
                    objectSrc: ["'none'"],
                    frameAncestors: ["'none'"],
                    baseUri: ["'self'"],
                    formAction: ["'self'"],
                    // The site is served over HTTP behind the load balancer, so do not ask browsers to upgrade requests.
                    upgradeInsecureRequests: null,
                },
            },
        }),
    );

    app.use(express.json({ limit: '10kb' }));
    app.use(express.static(path.join(__dirname, 'static')));

    app.get('/health', (_req, res) => {
        res.json({ status: 'ok' });
    });

    // The API is the only place that writes, so it gets the limit. 120 requests a minute per client is generous for a
    // person and tight for a script.
    const items = rateLimit({
        windowMs: 60_000,
        limit: Number(process.env.RATE_LIMIT_PER_MINUTE || 120),
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: { error: 'too many requests, try again in a minute' },
    });
    app.get('/items', items, getItems);
    app.post('/items', items, addItem);
    app.put('/items/:id', items, updateItem);
    app.delete('/items/:id', items, deleteItem);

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

module.exports = { createApp, trustProxyHops };
