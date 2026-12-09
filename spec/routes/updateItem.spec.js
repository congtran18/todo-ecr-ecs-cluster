const db = require('../../src/persistence');
const updateItem = require('../../src/routes/updateItem');
const ITEM = {
    id: 12345
};

jest.mock('../../src/persistence', () => ({
    getItem: jest.fn(),
    updateItem: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

test('it updates items correctly', async () => {
    const req = {
        params: {
            id: 1234
        },
        body: {
            name: 'New title',
            completed: false
        },
    };
    const res = {
        send: jest.fn()
    };

    db.updateItem.mockResolvedValue(true);
    db.getItem.mockResolvedValue(ITEM);

    await updateItem(req, res);

    expect(db.updateItem.mock.calls.length).toBe(1);
    expect(db.updateItem.mock.calls[0][0]).toBe(req.params.id);
    expect(db.updateItem.mock.calls[0][1]).toEqual({
        name: 'New title',
        completed: false,
    });

    expect(db.getItem.mock.calls.length).toBe(1);
    expect(db.getItem.mock.calls[0][0]).toBe(req.params.id);

    expect(res.send.mock.calls[0].length).toBe(1);
    expect(res.send.mock.calls[0][0]).toEqual(ITEM);
});

test('it answers 404 when no item has that id', async () => {
    const req = { params: { id: 'missing' }, body: { name: 'x', completed: true } };
    const res = { status: jest.fn().mockReturnThis(), send: jest.fn() };

    db.updateItem.mockResolvedValue(false);

    await updateItem(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(db.getItem).not.toHaveBeenCalled();
});

test('it rejects a body without a valid name or completed flag', async () => {
    const res = { status: jest.fn().mockReturnThis(), send: jest.fn() };

    await updateItem({ params: { id: '1' }, body: { name: '', completed: true } }, res);
    await updateItem({ params: { id: '1' }, body: { name: 'ok', completed: 'yes' } }, res);
    await updateItem({ params: { id: '1' } }, res);

    expect(res.status.mock.calls).toEqual([[400], [400], [400]]);
    expect(db.updateItem).not.toHaveBeenCalled();
});
