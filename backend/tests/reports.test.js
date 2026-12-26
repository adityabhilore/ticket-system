const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, COMPANIES, STATUS, TICKETS, USERS } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

const get = async (as, url) => {
  const res = await app.request('GET', url, { token: app.tokens[as] });
  assert.equal(res.status, 200, res.text);
  return res.body.data;
};

const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key]), 0);

/** Set the status of the first ticket, with a deadline one hour ago. */
const makeLate = (statusId) =>
  app.query(
    'UPDATE Tickets SET StatusID = ?, IsOverdue = 0, SLADeadline = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE TicketID = ?',
    [statusId, TICKETS.alpha]
  );

test('Admin, Manager and Reports pages show the same totals', async () => {
  // Only two of the three companies have a ticket. A company without tickets counts as 0.
  const companies = await get('manager', '/api/reports/dashboard');
  const support = companies.find((company) => company.CompanyID === COMPANIES.support);
  assert.equal(Number(support.TotalTickets), 0);
  assert.equal(Number(support.OpenTickets), 0);

  assert.equal(sum(companies, 'TotalTickets'), 2);
  assert.equal((await get('admin', '/api/admin/stats')).totalTickets, 2);
  assert.equal(sum((await get('admin', '/api/admin/reports')).byStatus, 'total'), 2);
});

test('a late ticket is overdue on every page until it is resolved or closed', async () => {
  const cases = [
    [STATUS.OPEN, 1],
    [STATUS.ON_HOLD, 1],
    [STATUS.REOPENED, 1],
    [STATUS.RESOLVED, 0],
    [STATUS.CLOSED, 0],
  ];
  for (const [statusId, expected] of cases) {
    await makeLate(statusId);
    const reports = await get('admin', '/api/admin/reports');
    const counts = {
      adminDashboard: (await get('admin', '/api/admin/stats')).overdueTickets,
      adminReports: reports.summary.overdue,
      companyTable: sum(reports.companies, 'overdue'),
      engineerTable: sum(reports.engineers, 'overdue'),
      managerDashboard: sum(await get('manager', '/api/reports/dashboard'), 'OverdueTickets'),
    };
    for (const [page, count] of Object.entries(counts)) {
      assert.equal(count, expected, `${page}, status ${statusId}`);
    }
  }
});

test('Clients see the response times set by the Admin', async () => {
  await app.query("UPDATE Priority SET SLAHours = 5 WHERE Name = 'Critical'");
  const priorities = await get('client', '/api/tickets/priorities');
  assert.equal(priorities.find((priority) => priority.Name === 'Critical').SLAHours, 5);
  assert.equal((await app.request('GET', '/api/tickets/priorities')).status, 401);
});

test('A Manager sees on-time figures for every company', async () => {
  await app.query(
    'UPDATE Tickets SET StatusID = ?, ResolvedAt = NOW(), SLADeadline = DATE_ADD(NOW(), INTERVAL 1 HOUR)',
    [STATUS.CLOSED]
  );
  const report = await get('manager', '/api/reports/sla');
  assert.equal(Number(report.CompletedTickets), 2);
  assert.equal(Number(report.CompletedOnTime), 2);
});

test('a ticket solved on time stays on time in every report when it is closed or edited later', async () => {
  const setStatus = async (statusId) => {
    const url = `/api/tickets/${TICKETS.alpha}/status`;
    const res = await app.request('PUT', url, { token: app.tokens.manager, body: { statusId } });
    assert.equal(res.status, 200, res.text);
  };
  const onTime = async () => {
    const { summary, trend: { points } } = await get('admin', '/api/admin/reports?days=7');
    const { SLAPercentage } = await get('manager', '/api/reports/sla');
    const [ticket] = (await get('client', '/api/tickets')).filter((row) => row.TicketID === TICKETS.alpha);
    const rate = (onTime, finished) => (finished > 0 ? Math.round((onTime / finished) * 100) : null);
    const trend = rate(sum(points, 'onTime'), sum(points, 'finished'));
    return { admin: rate(summary.onTime, summary.finished), trend, manager: SLAPercentage, hours: summary.averageHours, solved: ticket.ResolvedAt };
  };
  await app.query('UPDATE Tickets SET IsDeleted = 1 WHERE TicketID = ?', [TICKETS.beta]);

  // Raised 10 hours ago, due 2 hours ago, solved 4 hours ago
  await app.query(
    `UPDATE Tickets SET StatusID = ?, ResolvedAt = NULL, CreatedAt = DATE_SUB(NOW(), INTERVAL 10 HOUR),
       SLADeadline = DATE_SUB(NOW(), INTERVAL 2 HOUR) WHERE TicketID = ?`,
    [STATUS.IN_PROGRESS, TICKETS.alpha]
  );
  await setStatus(STATUS.RESOLVED);
  assert.ok((await onTime()).solved);
  assert.equal((await onTime()).admin, 0); // solved just now, so late
  await app.query('UPDATE Tickets SET ResolvedAt = DATE_SUB(NOW(), INTERVAL 4 HOUR)');
  const solved = await onTime();
  assert.deepEqual([solved.admin, solved.trend, solved.manager, solved.hours], [100, 100, 100, 6]);

  // Closing, reassigning and the SLA check come later and change nothing
  await setStatus(STATUS.CLOSED);
  const byAdmin = async (url) => {
    const res = await app.request('PUT', url, { token: app.tokens.admin, body: { engineerId: USERS.otherEngineer.id } });
    assert.equal(res.status, 200, res.text);
  };
  await byAdmin(`/api/admin/tickets/${TICKETS.alpha}/reassign`);
  await byAdmin(`/api/tickets/${TICKETS.alpha}/assign`);
  await app.runSlaCheck();
  assert.deepEqual(await onTime(), solved);

  // Reopening gives it a new deadline, so solving it again now is on time
  await setStatus(STATUS.REOPENED);
  assert.equal((await onTime()).solved, null);
  await setStatus(STATUS.CLOSED);
  const again = await onTime();
  assert.deepEqual([again.admin, again.trend, again.manager], [100, 100, 100]);
});

test('the Admin report counts tickets on the day they were raised and finished, for the chosen period', async () => {
  const setDates = (id, raisedDaysAgo, finishedDaysAgo) =>
    app.query(
      `UPDATE Tickets SET IsDeleted = 0, StatusID = ?, CreatedAt = DATE_SUB(NOW(), INTERVAL ? DAY),
         ResolvedAt = DATE_SUB(NOW(), INTERVAL ? DAY), SLADeadline = DATE_SUB(NOW(), INTERVAL 1 DAY) WHERE TicketID = ?`,
      [STATUS.RESOLVED, raisedDaysAgo, finishedDaysAgo, id]
    );
  await setDates(TICKETS.alpha, 20, 2); // on time
  await setDates(TICKETS.beta, 3, 0); // late

  const week = await get('admin', '/api/admin/reports?days=7');
  assert.equal(week.trend.points.length, 7);
  assert.deepEqual(week.trend.points.map((day) => day.raised), [0, 0, 0, 1, 0, 0, 0]);
  assert.deepEqual(week.trend.points.map((day) => day.finished), [0, 0, 0, 0, 1, 0, 1]);
  assert.deepEqual(week.trend.points.map((day) => day.late), [0, 0, 0, 0, 0, 0, 1]);
  assert.equal(week.trend.points[6].start, new Date().toLocaleDateString('en-CA'));
  assert.deepEqual([week.summary.total, week.summary.onTime], [1, 0]); // only beta was raised this week
  assert.equal(week.companies.find((company) => company.id === COMPANIES.alpha).total, 0);

  const month = await get('admin', '/api/admin/reports?days=30');
  assert.deepEqual([month.summary.total, month.summary.finished, month.summary.onTime], [2, 2, 1]);
  assert.deepEqual([month.trend.unit, sum(month.trend.points, 'raised')], ['day', 2]);

  const quarter = await get('admin', '/api/admin/reports?days=90');
  assert.deepEqual([quarter.trend.unit, quarter.trend.points.length, sum(quarter.trend.points, 'finished')], ['week', 13, 2]);
  const always = await get('admin', '/api/admin/reports');
  assert.deepEqual([always.trend.unit, always.trend.points.length, sum(always.trend.points, 'raised')], ['month', 12, 2]);

  for (const days of ['0', '-1', 'x', '1%20OR%201']) {
    const res = await app.request('GET', `/api/admin/reports?days=${days}`, { token: app.tokens.admin });
    assert.equal(res.status, 400, days);
  }
});

test('Ratings cover every company, for Managers and Admins only', async () => {
  await app.query('UPDATE Tickets SET IsDeleted = 0, StatusID = ?, ResolvedAt = NOW()', [STATUS.CLOSED]);
  const empty = await get('admin', '/api/csat/stats');
  assert.deepEqual([empty.total, empty.average, empty.finished], [0, null, { total: 2, rated: 0 }]);

  await app.query(
    `INSERT INTO CSATRatings (TicketID, UserID, Stars, Comment, CreatedAt) VALUES
       (?, ?, 5, 'Fast and friendly', NOW()), (?, ?, 2, 'It took too long', DATE_SUB(NOW(), INTERVAL 40 DAY))`,
    [TICKETS.alpha, USERS.client.id, TICKETS.beta, USERS.betaClient.id]
  );
  for (const as of ['admin', 'manager']) {
    const all = await get(as, '/api/csat/stats');
    assert.deepEqual([all.total, all.average, all.low, all.finished], [2, 3.5, 1, { total: 2, rated: 2 }]);
    assert.deepEqual(all.ratings.map((rating) => [rating.CompanyName, rating.Comment]),
      [['alpha', 'Fast and friendly'], ['beta', 'It took too long']]);
    assert.strictEqual(all.byProduct[0].average, 3.5);
  }
  const recent = await get('admin', '/api/csat/stats?days=30');
  assert.deepEqual([recent.total, recent.average, recent.ratings.length], [1, 5, 1]);

  await app.query('UPDATE Tickets SET IsDeleted = 1 WHERE TicketID = ?', [TICKETS.beta]);
  assert.equal((await get('admin', '/api/csat/stats')).total, 1);

  for (const as of ['engineer', 'client']) {
    assert.equal((await app.request('GET', '/api/csat/stats', { token: app.tokens[as] })).status, 403);
  }
});
