const crypto = require('node:crypto');
const db = require('../persistence');
const { isValidName, MAX_NAME_LENGTH } = require('../validation');

module.exports = async (req, res) => {
    const name = req.body?.name;
    if (!isValidName(name)) {
        return res.status(400).send({ error: `name must be 1 to ${MAX_NAME_LENGTH} characters` });
    }

    const item = {
        id: crypto.randomUUID(),
        name,
        completed: false,
    };

    await db.storeItem(item);
    res.send(item);
};
