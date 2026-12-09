const db = require('../persistence');
const { isValidName, MAX_NAME_LENGTH } = require('../validation');

module.exports = async (req, res) => {
    const { name, completed } = req.body ?? {};
    if (!isValidName(name) || typeof completed !== 'boolean') {
        return res
            .status(400)
            .send({ error: `name must be 1 to ${MAX_NAME_LENGTH} characters and completed must be true or false` });
    }

    const found = await db.updateItem(req.params.id, { name, completed });
    if (!found) return res.status(404).send({ error: 'item not found' });

    res.send(await db.getItem(req.params.id));
};
