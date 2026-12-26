const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, STATUS, TICKETS, USERS } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

/** Give the ticket a 100 minute deadline of which `used` minutes are gone. */
const setUsed = (used, statusId = STATUS.IN_PROGRESS) =>
  app.query(
    `UPDATE Tickets
     SET CreatedAt = DATE_SUB(NOW(), INTERVAL ? MINUTE),
         ReopenedAt = NULL,
         SLADeadline = DATE_ADD(NOW(), INTERVAL ? MINUTE),
         StatusID = ?
     WHERE TicketID = ?`,
    [used, 100 - used, statusId, TICKETS.alpha]
  );
const alerts = async () =>
  (await app.query('SELECT UserID, Type FROM Notifications ORDER BY NotificationID')).map(
    ({ UserID, Type }) => `${UserID}:${Type}`
  );
const { engineer, manager, admin } = USERS;

beforeEach(async () => {
  await app.query('DELETE FROM Notifications');
  await app.query('DELETE FROM AuditLogs');
  await app.query('UPDATE Tickets SET SLAAlertLevel = 0, IsOverdue = 0, AssignedTo = ?', [engineer.id]);
});

test('alerts escalate from engineer to manager to admin, each sent once', async () => {
  await setUsed(60);
  await app.runSlaCheck();
  assert.deepEqual(await alerts(), []);

  await setUsed(80);
  await app.runSlaCheck();
  await app.runSlaCheck();
  const first = [`${engineer.id}:sla_warning`];
  assert.deepEqual(await alerts(), first);

  await setUsed(95);
  await app.runSlaCheck();
  const second = [...first, `${engineer.id}:sla_warning`, `${manager.id}:sla_warning`];
  assert.deepEqual((await alerts()).sort(), [...second].sort());

  await setUsed(101);
  await app.runSlaCheck();
  await app.runSlaCheck();
  const third = [engineer, manager, admin].map((user) => `${user.id}:sla_breach`);
  assert.deepEqual((await alerts()).sort(), [...second, ...third].sort());

  const [ticket] = await app.query('SELECT IsOverdue FROM Tickets WHERE TicketID = ?', [TICKETS.alpha]);
  assert.equal(ticket.IsOverdue, 1);

  const emails = await app.query("SELECT 1 FROM EmailNotifications WHERE TemplateType LIKE 'SLA%'");
  assert.equal(emails.length, 6);
});

test('a ticket without an engineer warns the managers', async () => {
  await app.query('UPDATE Tickets SET AssignedTo = NULL WHERE TicketID = ?', [TICKETS.alpha]);
  await setUsed(80);
  await app.runSlaCheck();
  assert.deepEqual(await alerts(), [`${manager.id}:sla_warning`]);
});

test('finished and on-hold tickets raise no alerts', async () => {
  for (const status of [STATUS.ON_HOLD, STATUS.RESOLVED, STATUS.CLOSED]) {
    await setUsed(120, status);
    await app.runSlaCheck();
  }
  assert.deepEqual(await alerts(), []);

  await setUsed(120, STATUS.REOPENED);
  await app.runSlaCheck();
  assert.equal((await alerts()).length, 3);
});

test('every way to reopen a ticket gives it a new deadline and new warnings', async () => {
  const url = `/api/tickets/${TICKETS.alpha}`;
  const setStatus = (statusId) =>
    app.request('PUT', `${url}/status`, { token: app.tokens.manager, body: { statusId } });
  const read = async () => (await app.query(
    `SELECT t.StatusID, t.SLAAlertLevel, t.IsOverdue, t.ResolvedAt, p.SLAHours * 60 AS allowed,
            TIMESTAMPDIFF(SECOND, NOW(), t.SLADeadline) / 60 AS minutesLeft
     FROM Tickets t JOIN Priority p ON p.PriorityID = t.PriorityID WHERE t.TicketID = ?`, [TICKETS.alpha]
  ))[0];
  const ways = {
    'staff, to Reopened': () => setStatus(STATUS.REOPENED),
    'staff, to In Progress': () => setStatus(STATUS.IN_PROGRESS),
    'the client on the ticket page': () =>
      app.request('POST', `${url}/answer`, { token: app.tokens.client, body: { fixed: false, reason: 'Broken' } }),
    'the link in the email': () => app.request('GET', `${url}/confirm-resolved?token=abc&action=reopen`),
  };
  for (const [way, reopen] of Object.entries(ways)) {
    await setUsed(5000, STATUS.RESOLVED); // long past its deadline
    await app.query(
      `UPDATE Tickets SET SLAAlertLevel = 100, IsOverdue = 1, ResolvedAt = NOW(), ReopenToken = 'abc',
         ReopenTokenExp = DATE_ADD(NOW(), INTERVAL 1 DAY) WHERE TicketID = ?`, [TICKETS.alpha]
    );
    assert.equal((await reopen()).status, 200, way);

    const ticket = await read();
    assert.ok(![STATUS.RESOLVED, STATUS.CLOSED].includes(ticket.StatusID), way);
    assert.ok(Math.abs(ticket.minutesLeft - ticket.allowed) < 1, `${way}: ${ticket.minutesLeft} minutes left`);
    assert.deepEqual([ticket.SLAAlertLevel, ticket.IsOverdue, ticket.ResolvedAt], [0, 0, null], way);

    // The time used counts from the reopening, not from when it was raised
    await app.query('DELETE FROM Notifications');
    await app.runSlaCheck();
    assert.deepEqual(await alerts(), [], way);
  }

  // 80% of the new time is gone
  await app.query(
    `UPDATE Tickets SET ReopenedAt = DATE_SUB(NOW(), INTERVAL 80 MINUTE),
       SLADeadline = DATE_ADD(NOW(), INTERVAL 20 MINUTE) WHERE TicketID = ?`, [TICKETS.alpha]
  );
  await app.runSlaCheck();
  assert.deepEqual(await alerts(), [`${engineer.id}:sla_warning`]);

  // A ticket that was not solved cannot win time by a change of status
  const before = (await read()).minutesLeft;
  await setStatus(STATUS.REOPENED);
  assert.ok(Math.abs((await read()).minutesLeft - before) < 1);
});

test('an alert keeps UpdatedAt, and Clients do not see it in the activity', async () => {
  await setUsed(80);
  await app.query("UPDATE Tickets SET UpdatedAt = '2026-01-01 10:00:00' WHERE TicketID = ?", [TICKETS.alpha]);
  await app.runSlaCheck();
  const [ticket] = await app.query(
    "SELECT UpdatedAt = '2026-01-01 10:00:00' AS kept FROM Tickets WHERE TicketID = ?",
    [TICKETS.alpha]
  );
  assert.equal(ticket.kept, 1);

  for (const url of ['/api/tickets/activity', `/api/tickets/${TICKETS.alpha}`]) {
    const seenBy = async (as) => (await app.request('GET', url, { token: app.tokens[as] })).text;
    assert.ok((await seenBy('manager')).includes('SLA warning'), url);
    assert.ok(!(await seenBy('client')).includes('SLA warning'), url);
  }
});

test('Admins can reassign a ticket', async () => {
  const reassign = (ticketId) =>
    app.request('PUT', `/api/admin/tickets/${ticketId}/reassign`, {
      token: app.tokens.admin,
      body: { engineerId: USERS.otherEngineer.id },
    });
  assert.equal((await reassign(TICKETS.alpha)).status, 200);
  assert.equal((await reassign(9999)).status, 404);
  const [ticket] = await app.query('SELECT AssignedTo FROM Tickets WHERE TicketID = ?', [TICKETS.alpha]);
  assert.equal(ticket.AssignedTo, USERS.otherEngineer.id);
});
