const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { io } = require('socket.io-client');
const { startTestApp, TICKETS, USERS } = require('./helpers/testApp');

let app;
const sockets = [];
before(async () => { app = await startTestApp(); });
after(async () => {
  sockets.forEach((socket) => socket.disconnect());
  await app?.stop();
});

/** Connect as a user and record the events received. */
const listen = async (as) => {
  const socket = io(app.origin, { auth: { token: app.tokens[as] }, forceNew: true });
  sockets.push(socket);
  const events = [];
  socket.onAny((name, payload) => events.push([name, payload]));
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return events;
};
// Long enough for an event that should not arrive to show up.
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

test('a connection needs a valid token', async () => {
  const forged = jwt.sign({ userId: USERS.admin.id, role: 'Admin' }, 'wrong-secret', { expiresIn: '1h' });
  for (const token of [undefined, 'nonsense', forged]) {
    const socket = io(app.origin, { auth: { token }, forceNew: true, reconnection: false });
    sockets.push(socket);
    const err = await new Promise((resolve, reject) => {
      socket.once('connect_error', resolve);
      socket.once('connect', () => reject(new Error('Connected without a valid token')));
    });
    assert.equal(err.message, 'Unauthorized');
  }
});

test('a deleted user loses access at once and is not offered for chats', async () => {
  const { taggedClient: user } = USERS;
  const token = app.tokens.taggedClient;
  const status = async (url) => (await app.request('GET', url, { token })).status;
  const setUser = (sql) => app.query(`UPDATE Users SET ${sql} WHERE UserID = ?`, [user.id]);
  const chatUsers = async () =>
    (await app.request('GET', '/api/messages/users', { token: app.tokens.admin })).body.data.map((row) => row.UserID);

  // A changed role, company or inactive company also needs a new login
  assert.equal(await status('/api/tickets'), 200);
  await setUser("Role = 'Manager'");
  assert.equal(await status('/api/tickets'), 401);
  await setUser("Role = 'Client'");
  await app.query("UPDATE Companies SET Status = 'Inactive' WHERE CompanyID = ?", [user.companyId]);
  assert.equal(await status('/api/tickets'), 401);
  await app.query("UPDATE Companies SET Status = 'Active' WHERE CompanyID = ?", [user.companyId]);
  assert.equal(await status('/api/tickets'), 200);

  await listen('taggedClient');
  const socket = sockets[sockets.length - 1];
  const closed = new Promise((resolve) => socket.once('disconnect', resolve));
  assert.ok((await chatUsers()).includes(user.id));

  const deleted = await app.request('DELETE', `/api/admin/users/${user.id}`, { token: app.tokens.admin });
  assert.equal(deleted.status, 200, deleted.text);
  await closed;
  for (const url of ['/api/tickets', '/api/auth/me', '/api/messages/users']) assert.equal(await status(url), 401, url);
  await assert.rejects(listen('taggedClient'), /Unauthorized/);
  assert.ok(!(await chatUsers()).includes(user.id));
  const chat = await app.request('POST', '/api/messages/conversations', {
    token: app.tokens.admin, body: { otherUserId: user.id },
  });
  assert.equal(chat.status, 404);
});

test('chat events reach only the people in the conversation', async () => {
  const [admin, manager, client] = await Promise.all(['admin', 'manager', 'client'].map(listen));
  const send = (method, as, url, body) => app.request(method, url, { token: app.tokens[as], body });

  const started = await send('POST', 'admin', '/api/messages/conversations', { otherUserId: USERS.manager.id });
  const { conversationId } = started.body;
  const url = `/api/messages/${conversationId}`;
  assert.equal((await send('POST', 'admin', url, { messageText: 'Private text' })).status, 200);
  await app.waitFor(() => manager.length > 0, 'the message event');
  await settle();
  assert.deepEqual(manager, [['messages:new', { conversationId }]]);
  assert.deepEqual(admin, [['messages:new', { conversationId }]]);

  // Reading is announced once, to the reader. A second read changes nothing.
  await send('GET', 'manager', url);
  await send('GET', 'manager', url);
  await app.waitFor(() => manager.length > 1, 'the read event');
  await settle();
  assert.deepEqual(manager.slice(1), [['messages:read', { conversationId }]]);
  assert.equal(admin.length, 1);
  assert.deepEqual(client, []);
});

test('notification events reach the people notified', async () => {
  const [engineer, otherEngineer] = await Promise.all(['engineer', 'otherEngineer'].map(listen));
  const res = await app.request('POST', `/api/tickets/${TICKETS.alpha}/comment`, {
    token: app.tokens.client,
    body: { content: 'Any news?' },
  });
  assert.equal(res.status, 200, res.text);
  await app.waitFor(() => engineer.length > 0, 'the notification event');
  await settle();
  assert.deepEqual(engineer, [['notifications:changed', {}]]);
  assert.deepEqual(otherEngineer, []);

  const [{ NotificationID: id }] = await app.query(
    'SELECT NotificationID FROM Notifications WHERE UserID = ?', [USERS.engineer.id]
  );
  await app.request('PUT', `/api/auth/notifications/${id}/read`, { token: app.tokens.engineer });
  await app.waitFor(() => engineer.length > 1, 'the event after reading');
});
