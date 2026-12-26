/**
 * Set up a new database: create the tables, then the first company and Admin.
 * Uses the DB_ settings in backend/.env. It creates the database if it does not
 * exist, and never changes one that already has users.
 *
 * Usage (from backend/): node scripts/setup-database.js
 */
const mysql = require('mysql2/promise');
const { connectionConfig } = require('../config/database');
const { getState, createTables, createFirstAdmin } = require('../setup/setupDatabase');
const { ask, askNewPassword } = require('../utils/prompt');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const askRequired = async (prompt) => {
  const answer = await ask(prompt);
  if (!answer) throw new Error('This cannot be empty.');
  return answer;
};

const askEmail = async (prompt) => {
  const answer = await askRequired(prompt);
  if (!EMAIL.test(answer)) throw new Error(`"${answer}" is not an email address.`);
  return answer;
};

const connect = async () => {
  const config = { ...connectionConfig, multipleStatements: true };
  try {
    return await mysql.createConnection(config);
  } catch (err) {
    if (err.code !== 'ER_BAD_DB_ERROR') throw err;
  }

  const db = await mysql.createConnection({ ...config, database: undefined });
  try {
    await db.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [
      config.database,
    ]);
    await db.changeUser({ database: config.database });
  } catch (err) {
    await db.end();
    throw err;
  }
  console.log(`Created the database ${config.database}.`);
  return db;
};

async function main() {
  if (!process.env.DB_DATABASE) throw new Error('Set DB_DATABASE in backend/.env first.');
  if (!process.stdin.isTTY) throw new Error('Run this in an interactive terminal.');

  const { host, port, database } = connectionConfig;
  console.log(`Database: ${database} on ${host}:${port}`);

  const db = await connect();
  try {
    const state = await getState(db);
    if (state === 'in-use') {
      throw new Error('This database already has users, so it is already set up. Nothing was changed.');
    }
    if (state === 'other') {
      throw new Error('This database has other or incomplete tables. Nothing was changed. Use an empty database.');
    }
    if (state === 'empty') {
      await createTables(db);
      console.log('Created the tables.');
    }

    console.log('\nNow add your own company and the first Admin.');
    const admin = {
      companyName: await askRequired('Company name: '),
      companyEmail: await askEmail('Company email: '),
      name: await askRequired('Admin name: '),
      email: await askEmail('Admin email (used to log in): '),
      password: await askNewPassword(),
    };
    await createFirstAdmin(db, admin);
    console.log(`\nDone. Start the app and log in as ${admin.email}.`);
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exitCode = 1;
});
