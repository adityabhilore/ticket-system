const fs = require('fs');
const path = require('path');
const { hashPassword } = require('../utils/auth');

const readSchema = () => fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

const tableNames = (schema) =>
  [...schema.matchAll(/^CREATE TABLE `(\w+)`/gm)].map((match) => match[1].toLowerCase());

/**
 * What the connected database holds: 'empty', 'ready' (all tables, no users yet),
 * 'in-use' (it has users) or 'other' (some tables are missing).
 */
const getState = async (db) => {
  const [tables] = await db.query(
    'SELECT LOWER(table_name) AS name FROM information_schema.tables WHERE table_schema = DATABASE()'
  );
  if (tables.length === 0) return 'empty';

  const found = new Set(tables.map((table) => table.name));
  if (!tableNames(readSchema()).every((name) => found.has(name))) return 'other';

  const [users] = await db.query('SELECT 1 FROM Users LIMIT 1');
  return users.length > 0 ? 'in-use' : 'ready';
};

/** Create every table and its starting rows. `db` needs `multipleStatements: true`. */
const createTables = async (db) => {
  if ((await getState(db)) !== 'empty') throw new Error('The database is not empty.');
  await db.query(readSchema());
};

/** Add the support company and its first Admin, or neither. */
const createFirstAdmin = async (db, { companyName, companyEmail, name, email, password }) => {
  const passwordHash = await hashPassword(password);
  await db.beginTransaction();
  try {
    const [company] = await db.query(
      "INSERT INTO Companies (Name, Email, Status) VALUES (?, ?, 'Active')",
      [companyName, companyEmail]
    );
    await db.query(
      "INSERT INTO Users (Name, Email, PasswordHash, CompanyID, Role) VALUES (?, ?, ?, ?, 'Admin')",
      [name, email, passwordHash, company.insertId]
    );
    await db.commit();
  } catch (err) {
    await db.rollback();
    throw err;
  }
};

module.exports = { getState, createTables, createFirstAdmin };
