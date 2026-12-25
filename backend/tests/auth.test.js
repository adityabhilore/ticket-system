const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, COMPANIES, PASSWORD, USERS } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

const forgotPassword = (email) =>
  app.request('POST', '/api/auth/forgot-password', { body: { email } });
const resetPassword = (token, password) =>
  app.request('POST', '/api/auth/reset-password', { body: { token, password } });

test('login rejects a wrong password and an unknown email', async () => {
  assert.equal((await app.login(USERS.admin.email, 'wrong-password')).status, 401);
  assert.equal((await app.login('nobody@example.com')).status, 401);
});

test('Gmail addresses with dots and +tags log in to their own account', async () => {
  const plain = await app.login(USERS.client.email);
  const tagged = await app.login(USERS.taggedClient.email);
  assert.equal(plain.body.data.user.userId, USERS.client.id);
  assert.equal(tagged.body.data.user.userId, USERS.taggedClient.id);
});

test('private endpoints need a valid token', async () => {
  assert.equal((await app.request('GET', '/api/auth/me')).status, 401);
  assert.equal((await app.request('GET', '/api/auth/me', { token: 'not-a-token' })).status, 401);
  assert.equal((await app.request('GET', '/api/auth/me', { token: app.tokens.client })).status, 200);
});

for (const url of ['/api/auth/register', '/api/users/create']) {
  test(`${url} only lets Admins and Managers create users`, async () => {
    const create = (as, role) =>
      app.request('POST', url, {
        token: app.tokens[as],
        body: {
          name: 'New user',
          email: `${as || 'nobody'}-${role}-${url.length}@example.com`,
          password: PASSWORD,
          companyId: COMPANIES.alpha,
          role,
        },
      });

    assert.equal((await create(null, 'Admin')).status, 401);
    assert.equal((await create('client', 'Client')).status, 403);
    assert.equal((await create('engineer', 'Client')).status, 403);
    assert.equal((await create('manager', 'Admin')).status, 403);
    assert.equal((await create('manager', 'Superuser')).status, 400);
    assert.equal((await create('manager', 'Client')).status, 201);
    assert.equal((await create('admin', 'Admin')).status, 201);
  });
}

test('a reset link works once, and is never stored', async () => {
  const known = await forgotPassword(USERS.otherEngineer.email);
  const unknown = await forgotPassword('nobody@example.com');
  assert.equal(known.status, 200);
  assert.deepEqual(unknown.body, known.body, 'the reply must not reveal who has an account');

  const token = await app.waitFor(
    () => app.getOutput().match(/reset-password\?token=([a-f0-9]{64})/)?.[1],
    'the reset link in the log'
  );
  const [[row], [email]] = await app.waitFor(async () => {
    const rows = await app.query('SELECT TokenHash FROM PasswordResets');
    const emails = await app.query(
      "SELECT EmailBody FROM EmailNotifications WHERE TemplateType = 'password_reset'"
    );
    return emails.length > 0 && [rows, emails];
  }, 'the email log entry');
  assert.notEqual(row.TokenHash, token);
  assert.ok(!email.EmailBody.includes(token));

  assert.equal((await resetPassword(token, 'new-password-1')).status, 200);
  assert.equal((await resetPassword(token, 'new-password-2')).status, 400);
  assert.equal((await app.login(USERS.otherEngineer.email, 'new-password-1')).status, 200);
  assert.equal((await app.login(USERS.otherEngineer.email)).status, 401);
});

test('an expired reset link is rejected', async () => {
  const crypto = require('crypto');
  const token = 'a'.repeat(64);
  await app.query(
    'INSERT INTO PasswordResets (UserID, TokenHash, ExpiresAt) VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 1 MINUTE))',
    [USERS.client.id, crypto.createHash('sha256').update(token).digest('hex')]
  );
  assert.equal((await resetPassword(token, 'new-password-1')).status, 400);
  assert.equal((await app.login(USERS.client.email)).status, 200);
});

// Keep last: these use up the limits for the whole file.
test('reset requests are rate limited', async () => {
  const statuses = [];
  for (let i = 0; i < 4; i += 1) statuses.push((await forgotPassword('flood@example.com')).status);
  assert.deepEqual(statuses, [200, 200, 200, 429]);

  let last;
  for (let i = 0; i < 11; i += 1) last = await resetPassword('bad-token', 'new-password-1');
  assert.equal(last.status, 429);
});
