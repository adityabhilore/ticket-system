const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, STATUS, TICKETS, USERS } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

const getTicket = (as, id) =>
  app.request('GET', `/api/tickets/${id}`, { token: app.tokens[as] });
const setStatus = (as, id, statusId) =>
  app.request('PUT', `/api/tickets/${id}/status`, { token: app.tokens[as], body: { statusId } });

test('people only see the tickets they should', async () => {
  assert.equal((await getTicket('client', TICKETS.alpha)).status, 200);
  assert.equal((await getTicket('client', TICKETS.beta)).status, 403);
  assert.equal((await getTicket('engineer', TICKETS.alpha)).status, 200);
  assert.equal((await getTicket('otherEngineer', TICKETS.alpha)).status, 403);
  assert.equal((await getTicket('manager', TICKETS.beta)).status, 200);

  const list = async (as) => {
    const res = await app.request('GET', '/api/tickets', { token: app.tokens[as] });
    return res.body.data.map((ticket) => ticket.TicketID).sort();
  };
  assert.deepEqual(await list('client'), [TICKETS.alpha]);
  assert.deepEqual(await list('betaClient'), [TICKETS.beta]);
  assert.deepEqual(await list('otherEngineer'), []);
  assert.deepEqual(await list('manager'), [TICKETS.alpha, TICKETS.beta]);
});

test('the reopen token is not returned', async () => {
  await app.query("UPDATE Tickets SET ReopenToken = 'secret-reopen-token'");
  const res = await getTicket('admin', TICKETS.alpha);
  assert.equal(res.status, 200);
  assert.ok(!res.text.includes('secret-reopen-token'));
});

test('Managers can update any ticket, Engineers only their own, Clients none', async () => {
  assert.equal((await setStatus('client', TICKETS.alpha, STATUS.ON_HOLD)).status, 403);
  assert.equal((await setStatus('otherEngineer', TICKETS.alpha, STATUS.ON_HOLD)).status, 403);
  assert.equal((await setStatus('engineer', TICKETS.alpha, STATUS.ON_HOLD)).status, 200);
  assert.equal((await setStatus('manager', TICKETS.beta, STATUS.ON_HOLD)).status, 200);
  assert.equal((await setStatus('manager', TICKETS.beta, 9999)).status, 400);

  const rows = await app.query('SELECT StatusID FROM Tickets');
  assert.deepEqual(rows.map((row) => row.StatusID), [STATUS.ON_HOLD, STATUS.ON_HOLD]);
});

test('internal notes are hidden from Clients', async () => {
  const comment = (as, content, isInternal) =>
    app.request('POST', `/api/tickets/${TICKETS.alpha}/comment`, {
      token: app.tokens[as],
      body: { content, isInternal },
    });
  assert.equal((await comment('engineer', 'Public reply', false)).status, 200);
  assert.equal((await comment('engineer', 'Private note', true)).status, 200);
  assert.equal((await comment('betaClient', 'Not my ticket', false)).status, 403);

  const seenBy = async (as) =>
    (await getTicket(as, TICKETS.alpha)).body.data.comments.map((item) => item.Content);
  assert.deepEqual(await seenBy('client'), ['Public reply']);
  assert.deepEqual((await seenBy('engineer')).sort(), ['Private note', 'Public reply']);

  // Nor through the activity log, which keeps the start of every comment
  for (const url of [`/api/tickets/${TICKETS.alpha}`, '/api/tickets/activity?all=true']) {
    const { text } = await app.request('GET', url, { token: app.tokens.client });
    assert.doesNotMatch(text, /Private note|internal note/i, url);
    const staff = await app.request('GET', url, { token: app.tokens.engineer });
    assert.match(staff.text, /Added internal note/, url);
  }
});

test('the Client who raised a ticket is told about replies and status changes, not internal notes', async () => {
  const url = `/api/tickets/${TICKETS.beta}`;
  const send = (method, as, path, body) => app.request(method, `${url}${path}`, { token: app.tokens[as], body });
  const received = async () => (await app.query(
    'SELECT Type, Title FROM Notifications WHERE UserID = ? ORDER BY NotificationID', [USERS.betaClient.id]
  )).map((row) => `${row.Type}: ${row.Title}`);
  await app.query('DELETE FROM Notifications WHERE UserID = ?', [USERS.betaClient.id]);
  await app.query('UPDATE Tickets SET StatusID = ? WHERE TicketID = ?', [STATUS.IN_PROGRESS, TICKETS.beta]);

  await send('POST', 'engineer', '/comment', { content: 'Private note', isInternal: true });
  await send('POST', 'betaClient', '/comment', { content: 'My own message' });
  await send('PUT', 'engineer', '/status', { statusId: STATUS.IN_PROGRESS }); // no change
  assert.deepEqual(await received(), []);

  await send('POST', 'engineer', '/comment', { content: 'Public reply' });
  await send('PUT', 'engineer', '/status', { statusId: STATUS.ON_HOLD });
  assert.deepEqual(await received(), ['commented: New Comment', 'status_changed: Ticket On Hold']);
});

test('the Client who raised a resolved ticket can close or reopen it', async () => {
  const id = TICKETS.alpha;
  const answer = (as, body) =>
    app.request('POST', `/api/tickets/${id}/answer`, { token: app.tokens[as], body });
  const read = async () => (await app.query('SELECT StatusID, ResolvedAt FROM Tickets WHERE TicketID = ?', [id]))[0];
  const told = async () => (await app.query(
    "SELECT UserID FROM Notifications WHERE Type = 'status_changed' ORDER BY UserID"
  )).map((row) => row.UserID);
  const resolve = async () => {
    await app.query("UPDATE Tickets SET StatusID = ?, ResolvedAt = '2026-01-01 10:00:00' WHERE TicketID = ?", [STATUS.RESOLVED, id]);
    await app.query('DELETE FROM Notifications');
  };

  await app.query('UPDATE Tickets SET StatusID = ? WHERE TicketID = ?', [STATUS.IN_PROGRESS, id]);
  assert.equal((await answer('client', { fixed: true })).status, 409);

  await resolve();
  const solvedAt = (await read()).ResolvedAt;
  assert.equal((await answer('betaClient', { fixed: true })).status, 404);
  assert.equal((await answer('taggedClient', { fixed: true })).status, 403); // a colleague
  assert.equal((await answer('engineer', { fixed: true })).status, 403);
  assert.equal((await answer('client', {})).status, 400);
  assert.equal((await answer('client', { fixed: false, reason: ' ' })).status, 400);
  assert.equal((await read()).StatusID, STATUS.RESOLVED);

  assert.equal((await answer('client', { fixed: true })).status, 200);
  assert.equal((await read()).StatusID, STATUS.CLOSED);
  assert.deepEqual((await read()).ResolvedAt, solvedAt);
  assert.deepEqual(await told(), [USERS.engineer.id]);

  await resolve();
  const answers = await Promise.all([1, 2].map(() => answer('client', { fixed: false, reason: 'Still broken' })));
  assert.deepEqual(answers.map((res) => res.status).sort(), [200, 409]); // a double click counts once
  assert.equal((await read()).StatusID, STATUS.REOPENED);
  assert.equal((await read()).ResolvedAt, null);
  assert.deepEqual(await told(), [USERS.manager.id, USERS.engineer.id]);
  const { comments } = (await getTicket('engineer', id)).body.data;
  assert.equal(comments.filter((comment) => comment.Content === 'Still broken').length, 1);
});

test('assigning an engineer starts an Open ticket, keeps any other status, and tells the engineer', async () => {
  const id = TICKETS.alpha;
  const assign = (ticketId, engineerId) =>
    app.request('PUT', `/api/tickets/${ticketId}/assign`, { token: app.tokens.admin, body: { engineerId } });
  const told = async () => (await app.query(
    "SELECT UserID FROM Notifications WHERE Type = 'assigned' ORDER BY NotificationID"
  )).map((row) => row.UserID);
  const read = async () =>
    (await app.query('SELECT StatusID, AssignedTo, ResolvedAt FROM Tickets WHERE TicketID = ?', [id]))[0];
  const engineers = [USERS.otherEngineer.id, USERS.engineer.id];
  await app.query('DELETE FROM Notifications');

  for (const statusId of Object.values(STATUS)) {
    const solved = [STATUS.RESOLVED, STATUS.CLOSED].includes(statusId);
    await app.query('UPDATE Tickets SET StatusID = ?, ResolvedAt = ? WHERE TicketID = ?',
      [statusId, solved ? '2026-01-01 10:00:00' : null, id]);
    for (const engineerId of engineers) {
      assert.equal((await assign(id, engineerId)).status, 200);
      const ticket = await read();
      assert.equal(ticket.AssignedTo, engineerId);
      assert.equal(ticket.StatusID, statusId === STATUS.OPEN ? STATUS.IN_PROGRESS : statusId);
      assert.equal(Boolean(ticket.ResolvedAt), solved);
    }
  }
  assert.deepEqual(await told(), Object.values(STATUS).flatMap(() => engineers));

  await app.query('DELETE FROM Notifications');
  assert.equal((await assign(id, USERS.engineer.id)).status, 200); // already theirs
  assert.equal((await assign(id, USERS.client.id)).status, 404);
  assert.equal((await assign(9999, USERS.engineer.id)).status, 404);
  assert.deepEqual(await told(), []);
});

test('a new ticket gets the SLA deadline of its priority', async () => {
  for (const priority of await app.query('SELECT PriorityID, Name, SLAHours FROM Priority')) {
    const res = await app.request('POST', '/api/tickets', {
      token: app.tokens.client,
      body: { title: 'SLA test', description: 'Test', priorityId: priority.PriorityID },
    });
    assert.equal(res.status, 200, res.text);

    const [{ minutes }] = await app.query(
      'SELECT TIMESTAMPDIFF(MINUTE, CreatedAt, SLADeadline) AS minutes FROM Tickets WHERE TicketID = ?',
      [res.body.ticketId]
    );
    assert.ok(
      Math.abs(minutes - priority.SLAHours * 60) <= 1,
      `${priority.Name} should be ${priority.SLAHours} hours, got ${minutes / 60}`
    );
  }
});

test('a ticket without a title is rejected', async () => {
  const res = await app.request('POST', '/api/tickets', {
    token: app.tokens.client,
    body: { title: ' ', description: 'Test', priorityId: 1 },
  });
  assert.equal(res.status, 400);
});

test('only the Client who created a resolved ticket can rate it, once', async () => {
  const rate = (as) =>
    app.request('POST', '/api/csat/submit', {
      token: app.tokens[as],
      body: { ticketId: TICKETS.alpha, rating: 5, comment: 'Very helpful, thank you' },
    });
  const setTicketStatus = (statusId) =>
    app.query('UPDATE Tickets SET StatusID = ? WHERE TicketID = ?', [statusId, TICKETS.alpha]);

  await setTicketStatus(STATUS.IN_PROGRESS);
  assert.equal((await rate('client')).status, 400);
  await setTicketStatus(STATUS.RESOLVED);
  assert.equal((await rate('betaClient')).status, 403);
  assert.equal((await rate('taggedClient')).status, 403);
  assert.equal((await rate('manager')).status, 403);
  assert.equal((await rate('client')).status, 201);
  assert.equal((await rate('client')).status, 400);

  const ratings = await app.query('SELECT UserID, Stars FROM CSATRatings');
  assert.deepEqual(ratings.map((row) => ({ ...row })), [{ UserID: USERS.client.id, Stars: 5 }]);
});
