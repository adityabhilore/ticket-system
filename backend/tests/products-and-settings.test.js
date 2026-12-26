const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, COMPANIES } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

const asAdmin = (method, url, body) => app.request(method, url, { token: app.tokens.admin, body });

test('a product that is taken away from a company is no longer offered to its clients', async () => {
  const created = await asAdmin('POST', '/api/products', { productName: 'Shop', productVersion: '1.0' });
  const { productId } = created.body.data;
  const url = `/api/products/company/${COMPANIES.alpha}`;
  const offered = async () =>
    (await app.request('GET', url, { token: app.tokens.client })).body.data.map((product) => product.ProductID);

  assert.deepEqual(await offered(), []);
  for (let round = 0; round < 2; round += 1) { // assigning again restores the old row
    assert.equal((await asAdmin('POST', `${url}/assign/${productId}`)).status, 200);
    assert.deepEqual(await offered(), [productId]);
    assert.equal((await asAdmin('DELETE', `${url}/assign/${productId}`)).status, 200);
    assert.deepEqual(await offered(), []);
  }
});

test('only an Admin can see the products of another company', async () => {
  const status = async (as, companyId) =>
    (await app.request('GET', `/api/products/company/${companyId}`, { token: app.tokens[as] })).status;

  assert.equal(await status('client', COMPANIES.alpha), 200);
  assert.equal(await status('client', COMPANIES.beta), 403);
  assert.equal(await status('manager', COMPANIES.support), 200);
  assert.equal(await status('manager', COMPANIES.alpha), 403);
  assert.equal(await status('admin', COMPANIES.beta), 200);
});

test('SLA hours can be changed, with a log when the database allows one without a ticket', async () => {
  const [before] = await app.query('SELECT Name, SLAHours FROM Priority WHERE PriorityID = 1');
  const save = (slaHours) => asAdmin('PUT', '/api/admin/sla/1', { slaHours });

  // Before the migration the log fails, which must not look like a failed save
  await app.query('ALTER TABLE AuditLogs MODIFY TicketID INT NOT NULL');
  assert.equal((await save(5)).status, 200);
  assert.equal((await app.query('SELECT SLAHours FROM Priority WHERE PriorityID = 1'))[0].SLAHours, 5);

  await app.query('ALTER TABLE AuditLogs MODIFY TicketID INT NULL'); // migrations/allow-logs-without-ticket.js
  assert.equal((await save(6)).status, 200);
  const { data: [log] } = (await asAdmin('GET', '/api/admin/audit-logs')).body;
  assert.deepEqual(
    [log.TicketID, log.Action, log.OldValue, log.NewValue, log.UserName],
    [null, 'Updated SLA hours', `${before.Name}: 5 hours`, `${before.Name}: 6 hours`, 'admin']
  );

  assert.equal((await asAdmin('PUT', '/api/admin/sla/999', { slaHours: 5 })).status, 404);
});
