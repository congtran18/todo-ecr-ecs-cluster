// Pool options only. No MySQL server is needed: buildPoolOptions reads its inputs and returns a plain object.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildPoolOptions } = require('../../src/persistence/mysql');

const base = {
    MYSQL_HOST: 'db.internal',
    MYSQL_USER: 'app',
    MYSQL_PASSWORD: 'secret',
    MYSQL_DB: 'tasks',
};

test('without a CA file the connection is plain and carries no ssl option', () => {
    const options = buildPoolOptions(base);
    expect(options).toMatchObject({ host: 'db.internal', user: 'app', password: 'secret', database: 'tasks' });
    expect(options).not.toHaveProperty('ssl');
});

describe('with MYSQL_SSL_CA_FILE', () => {
    // A private directory per run: a fixed name in the shared temp dir can be pre-created as a symlink.
    const caDir = fs.mkdtempSync(path.join(os.tmpdir(), 'task-manager-ca-'));
    const caPath = path.join(caDir, 'ca.pem');
    const pem = '-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----\n';

    beforeAll(() => fs.writeFileSync(caPath, pem));
    afterAll(() => fs.rmSync(caDir, { recursive: true, force: true }));

    test('the CA is loaded and the server certificate is required to verify', () => {
        const options = buildPoolOptions({ ...base, MYSQL_SSL_CA_FILE: caPath });
        expect(options.ssl.ca.toString('utf8')).toBe(pem);
        expect(options.ssl.rejectUnauthorized).toBe(true);
    });

    test('a missing CA file stops startup instead of silently connecting without TLS', () => {
        expect(() => buildPoolOptions({ ...base, MYSQL_SSL_CA_FILE: `${caPath}.missing` })).toThrow(/ENOENT/);
    });
});
