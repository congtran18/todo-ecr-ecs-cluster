// Matches the varchar(255) column in both SQLite and MySQL.
const MAX_NAME_LENGTH = 255;

const isValidName = name => typeof name === 'string' && name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;

module.exports = { MAX_NAME_LENGTH, isValidName };
