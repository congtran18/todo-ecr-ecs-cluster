const crypto = require('node:crypto');
const db = require('../../src/persistence');
const addItem = require('../../src/routes/addItem');

jest.mock('../../src/persistence', () => ({
    removeItem: jest.fn(),
    storeItem: jest.fn(),
    getItem: jest.fn(),
}));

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
