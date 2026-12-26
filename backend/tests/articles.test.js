const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, TICKETS } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());
beforeEach(() => app.query('DELETE FROM Articles'));

const BODY = 'Open Settings, choose Security and follow the steps shown.';
const call = (method, as, url = '', body) =>
  app.request(method, `/api/articles${url}`, { token: app.tokens[as], body });
const add = async (as, title, extra = {}) => {
  const res = await call('POST', as, '', { title, body: BODY, isPublished: true, ...extra });
  assert.equal(res.status, 201, res.text);
  return res.body.data.ArticleID;
};
const titles = async (as, search = '') => {
  const res = await call('GET', as, `?search=${encodeURIComponent(search)}`);
  assert.equal(res.status, 200, res.text);
  return res.body.data.map((article) => article.Title);
};

test('drafts are seen by their author, Managers and Admins only', async () => {
  const id = await add('engineer', 'Draft about invoices', { isPublished: false });
  for (const [as, status] of [['engineer', 200], ['manager', 200], ['admin', 200], ['otherEngineer', 404], ['client', 404]]) {
    assert.equal((await call('GET', as, `/${id}`)).status, status, as);
    assert.equal((await titles(as)).length, status === 200 ? 1 : 0, as);
    assert.equal((await titles(as, 'invoice')).length, status === 200 ? 1 : 0, as);
  }
  assert.equal((await app.request('GET', '/api/articles')).status, 401);
});

test('staff write articles; only the author, Managers and Admins change them', async () => {
  const article = { title: 'Reset your password', body: BODY, isPublished: true };
  assert.equal((await call('POST', 'client', '', article)).status, 403);

  const id = await add('engineer', 'Reset your password');
  const changed = { ...article, title: 'Reset a forgotten password' };
  assert.equal((await call('PUT', 'client', `/${id}`, changed)).status, 403);
  assert.equal((await call('PUT', 'otherEngineer', `/${id}`, changed)).status, 403);
  assert.equal((await call('DELETE', 'otherEngineer', `/${id}`)).status, 403);
  assert.equal((await call('PUT', 'engineer', `/${id}`, changed)).status, 200);
  assert.deepEqual(await titles('client'), ['Reset a forgotten password']);
  assert.equal((await call('DELETE', 'manager', `/${id}`)).status, 200);
  assert.equal((await call('GET', 'client', `/${id}`)).status, 404);

  for (const bad of [{ title: 'abc' }, { body: 'short' }, { title: 'x'.repeat(201) }, { body: { a: 1 } }]) {
    assert.equal((await call('POST', 'engineer', '', { ...article, ...bad })).status, 400);
  }
});

test('the source ticket is checked, and hidden from readers', async () => {
  const id = await add('engineer', 'Article from a ticket', { sourceTicketId: TICKETS.alpha });
  assert.equal((await call('GET', 'engineer', `/${id}`)).body.data.SourceTicketID, TICKETS.alpha);
  for (const as of ['client', 'otherEngineer']) {
    const { data } = (await call('GET', as, `/${id}`)).body;
    assert.ok(!('SourceTicketID' in data) && !('AuthorID' in data), as);
    assert.equal(data.CanEdit, false);
  }
  const body = { title: 'Not my ticket', body: BODY, sourceTicketId: TICKETS.alpha };
  assert.equal((await call('POST', 'otherEngineer', '', body)).status, 400);
  assert.equal((await call('POST', 'manager', '', { ...body, sourceTicketId: 9999 })).status, 400);
});

test('search finds related articles, best match first', async () => {
  await add('manager', 'Exporting data', { body: 'You can export any report to a file from its page.' });
  await add('manager', 'Report does not open');
  await add('manager', 'Change your invoice address');
  await add('manager', 'पासवर्ड कैसे बदलें');

  assert.deepEqual(await titles('client', 'Reports are not opening'), ['Report does not open', 'Exporting data']);
  assert.deepEqual(await titles('client', 'invo'), ['Change your invoice address']);
  assert.deepEqual(await titles('client', 'पासवर्ड'), ['पासवर्ड कैसे बदलें']);
  assert.deepEqual(await titles('client', 'please help, there is an error'), []);
  // Search operators and quotes are ordinary text.
  for (const text of ['+-><()~*"@', "invoice' OR 1=1 --", '"unclosed report', '%']) await titles('client', text);
  assert.equal((await titles('client')).length, 4);

  const page = async (n) => (await call('GET', 'client', `?limit=3&page=${n}`)).body;
  assert.deepEqual([(await page(1)).hasMore, (await page(2)).data.length, (await page(2)).hasMore], [true, 1, false]);
});
