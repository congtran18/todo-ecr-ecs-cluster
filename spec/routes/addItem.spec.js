const crypto = require('node:crypto');
const db = require('../../src/persistence');
const addItem = require('../../src/routes/addItem');

jest.mock('../../src/persistence', () => ({
    removeItem: jest.fn(),
    storeItem: jest.fn(),
    getItem: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

test('it stores item correctly', async () => {
    const id = 'something-not-a-uuid';
    const spy = jest.spyOn(crypto, 'randomUUID').mockReturnValue(id);

    const name = 'A sample item';
    const req = {
        body: {
            name,
        },
    };
    const res = {
        send: jest.fn(),
    };

    await addItem(req, res);

    const expectedItem = {
        id,
        name,
        completed: false,
    };

    expect(db.storeItem).toHaveBeenCalledTimes(1);
    expect(db.storeItem).toHaveBeenCalledWith(expectedItem);
    expect(res.send).toHaveBeenCalledTimes(1);
    expect(res.send).toHaveBeenCalledWith(expectedItem);

    spy.mockRestore();
});

test('it rejects a missing or empty name with 400 and stores nothing', async () => {
    const res = { status: jest.fn().mockReturnThis(), send: jest.fn() };

    await addItem({ body: undefined }, res);
    await addItem({ body: { name: '   ' } }, res);
    await addItem({ body: { name: 'x'.repeat(256) } }, res);

    expect(res.status.mock.calls).toEqual([[400], [400], [400]]);
    expect(db.storeItem).not.toHaveBeenCalled();
});
