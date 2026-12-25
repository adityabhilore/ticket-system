const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, COMPANIES, STATUS, TICKETS } = require('./helpers/testApp');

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
  assert.equal(sum((await get('admin', '/api/admin/reports')).byStatus, 'count'), 2);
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
      adminReports: Number(reports.overduePending),
      engineerTable: sum(reports.engineerPerf, 'overdue'),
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
    'UPDATE Tickets SET StatusID = ?, UpdatedAt = NOW(), SLADeadline = DATE_ADD(NOW(), INTERVAL 1 HOUR)',
    [STATUS.CLOSED]
  );
  const report = await get('manager', '/api/reports/sla');
  assert.equal(Number(report.CompletedTickets), 2);
  assert.equal(Number(report.CompletedOnTime), 2);
});
