const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, COMPANIES, STATUS, USERS } = require('./helpers/testApp');

const LISTS = [['manager', '/api/tickets'], ['admin', '/api/admin/tickets']];
let app;

before(async () => {
  app = await startTestApp();
  await app.query('DELETE FROM Tickets');
  const priorities = await app.query('SELECT PriorityID, Name FROM Priority');
  const priorityId = (name) => priorities.find((priority) => priority.Name === name).PriorityID;

  const add = (id, { title = 'Routine request', company = 'alpha', priority = 'Low', status = STATUS.OPEN,
    engineer = USERS.engineer.id, ageDays = 100, dueHours = 24 }) =>
    app.query(
      `INSERT INTO Tickets (TicketID, Title, Description, CompanyID, CreatedBy, AssignedTo, PriorityID, StatusID, CreatedAt, SLADeadline)
       VALUES (?, ?, 'Test', ?, ?, ?, ?, ?, DATE_SUB(NOW(), INTERVAL ? DAY), DATE_ADD(NOW(), INTERVAL ? HOUR))`,
      [id, title, COMPANIES[company], USERS[company === 'alpha' ? 'client' : 'betaClient'].id, engineer,
        priorityId(priority), status, ageDays, dueHours]
    );

  // The tickets to find are the oldest, so they are far beyond the first page of 25
  await add(1, { title: 'Printer is not working', priority: 'Critical', ageDays: 300, dueHours: -5 });
  await add(2, { title: 'Discount shows 50% off', company: 'beta', ageDays: 290, engineer: null });
  await add(3, { title: 'Discount shows 50 rupees off', status: STATUS.CLOSED, ageDays: 280, dueHours: -9 });
  await add(4, { title: 'प्रिंटर काम नहीं कर रहा', status: STATUS.RESOLVED, ageDays: 270, engineer: USERS.otherEngineer.id });
  // All created in the same second
  for (let id = 100; id < 160; id += 1) await add(id, {});
  await add(500, { title: 'New request', ageDays: 1, dueHours: 1 });
});
after(() => app?.stop());

const list = async (as, url, params) => {
  const res = await app.request('GET', `${url}?${new URLSearchParams({ page: 1, limit: 25, ...params })}`, { token: app.tokens[as] });
  assert.equal(res.status, 200, res.text);
  return { ids: res.body.data.map((ticket) => ticket.TicketID), total: res.body.total, hasMore: res.body.hasMore };
};

test('search and filters check every ticket, not just the first page', async () => {
  const cases = [
    [{ search: 'printer' }, [1]],
    [{ search: 'working PRINTER' }, [1]],
    [{ search: 'प्रिंटर' }, [4]],
    [{ search: '#1' }, [1]],
    [{ search: '50%' }, [2]],
    [{ search: '500' }, [500]],
    [{ search: '_' }, []],
    [{ search: "' OR 1=1 -- " }, []],
    [{ status: 'finished' }, [3, 4]],
    [{ status: 'Closed' }, [3]],
    [{ status: 'nonsense' }, []],
    [{ priority: 'Critical' }, [1]],
    [{ company: COMPANIES.beta }, [2]],
    [{ company: 'abc' }, []],
    [{ engineer: 'none' }, [2]],
    [{ engineer: USERS.otherEngineer.id }, [4]],
    [{ overdue: 1 }, [1]],
    [{ days: 7 }, [500]],
    [{ search: 'discount', status: 'finished' }, [3]],
  ];
  for (const [as, url] of LISTS) {
    for (const [params, expected] of cases) {
      const { ids, total } = await list(as, url, params);
      assert.deepEqual(ids.sort((a, b) => a - b), expected, `${url} ${JSON.stringify(params)}`);
      assert.equal(total, expected.length);
    }
    assert.equal((await list(as, url, { status: 'active' })).total, 63);
  }
});

test('pages of a filtered list have every ticket once', async () => {
  for (const [as, url] of LISTS) {
    for (const sort of ['newest', 'oldest', 'priority', 'sla', 'unknown']) {
      const all = [];
      let page = 0;
      let hasMore = true;
      while (hasMore) {
        page += 1;
        const result = await list(as, url, { search: 'routine', sort, page });
        assert.equal(result.total, 60);
        all.push(...result.ids);
        hasMore = result.hasMore;
      }
      assert.equal(page, 3);
      assert.equal(new Set(all).size, 60, `${url} sorted by ${sort}`);
    }
  }
});

test('lists can be sorted', async () => {
  for (const [as, url] of LISTS) {
    assert.equal((await list(as, url, {})).ids[0], 500);
    assert.equal((await list(as, url, { sort: 'oldest' })).ids[0], 1);
    assert.equal((await list(as, url, { sort: 'priority' })).ids[0], 1);
    assert.deepEqual((await list(as, url, { sort: 'sla' })).ids.slice(0, 2), [1, 500]);
    const byDeadline = (await list(as, url, { sort: 'sla', limit: 100 })).ids;
    assert.deepEqual(byDeadline.slice(-2), [3, 4], 'finished tickets are last');
  }
});

test('filters never show tickets a user could not see before', async () => {
  assert.equal((await list('client', '/api/tickets', { company: COMPANIES.beta })).total, 0);
  assert.equal((await list('client', '/api/tickets', { search: '50%' })).total, 0);
  assert.equal((await list('betaClient', '/api/tickets', {})).total, 1);
  assert.equal((await list('engineer', '/api/tickets', { engineer: USERS.otherEngineer.id })).total, 0);
  assert.equal((await list('engineer', '/api/tickets', { engineer: 'none' })).total, 0);
});

test('filter options list only companies and engineers the user has tickets for', async () => {
  const options = async (as) => {
    const { status, body } = await app.request('GET', '/api/tickets/filter-options', { token: app.tokens[as] });
    return { status, companies: body.data?.companies.map((c) => c.name), engineers: body.data?.engineers.map((e) => e.name) };
  };
  for (const as of ['manager', 'admin']) {
    assert.deepEqual(await options(as), { status: 200, companies: ['alpha', 'beta'], engineers: ['engineer', 'otherEngineer'] });
  }
  assert.deepEqual(await options('otherEngineer'), { status: 200, companies: ['alpha'], engineers: ['otherEngineer'] });
  assert.equal((await options('client')).status, 403);
});
