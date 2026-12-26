const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp } = require('./helpers/testApp');
const { getState, createTables, createFirstAdmin } = require('../setup/setupDatabase');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

// The setup functions, working on the test app's own temporary database.
const db = () => ({
  query: async (sql, params) => [await app.query(sql, params)],
  beginTransaction: () => app.query('START TRANSACTION'),
  commit: () => app.query('COMMIT'),
  rollback: () => app.query('ROLLBACK'),
});

const admin = {
  companyName: 'New Support',
  companyEmail: 'office@new.example.com',
  name: 'First Admin',
  email: 'first@new.example.com',
  password: 'first-password-1',
};

test('a database with users is left alone', async () => {
  assert.equal(await getState(db()), 'in-use');
  await assert.rejects(createTables(db()), /not empty/);
});

test('the first Admin can log in and use the Admin pages', async () => {
  await createFirstAdmin(db(), admin);
  const login = await app.login(admin.email, admin.password);
  assert.equal(login.status, 200, login.text);
  const users = await app.request('GET', '/api/admin/users', { token: login.body.data.token });
  assert.equal(users.status, 200, users.text);
});

test('a failed Admin leaves no half-made company', async () => {
  await assert.rejects(
    createFirstAdmin(db(), { ...admin, companyEmail: 'second@new.example.com', name: null })
  );
  const found = await app.query("SELECT 1 FROM Companies WHERE Email = 'second@new.example.com'");
  assert.equal(found.length, 0);
});

test('tables without users are ready for the first Admin, incomplete tables are refused', async () => {
  await app.query('SET FOREIGN_KEY_CHECKS = 0');
  await app.query('DELETE FROM Users');
  assert.equal(await getState(db()), 'ready');
  await app.query('DROP TABLE Messages');
  assert.equal(await getState(db()), 'other');
});
