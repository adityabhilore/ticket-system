const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startTestApp, TICKETS, USERS } = require('./helpers/testApp');

const FILES_DIR = path.join(__dirname, '..', 'uploads', 'tickets');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

const url = (ticketId, id = '') => `/api/tickets/${ticketId}/attachments${id && `/${id}`}`;
const send = (method, as, ticketId, id, body) =>
  app.request(method, url(ticketId, id), { token: app.tokens[as], body });
const uploadFiles = (as, ticketId, files) => {
  const form = new FormData();
  for (const [name, content] of files) form.append('files', new Blob([content]), name);
  return send('POST', as, ticketId, '', form);
};
const countStored = () => fs.readdirSync(FILES_DIR).length;

test('files can be added, listed, downloaded and deleted', async () => {
  const added = await uploadFiles('client', TICKETS.alpha, [
    ['त्रुटी screenshot.png', 'image bytes'],
    ['server.log', 'log line'],
  ]);
  assert.equal(added.status, 201, added.text);

  const list = (await send('GET', 'engineer', TICKETS.alpha)).body.data;
  assert.deepEqual(list.map((file) => file.FileName), ['त्रुटी screenshot.png', 'server.log']);
  assert.ok(!('FilePath' in list[0]));
  assert.equal(list[0].CanDelete, false);

  const file = await send('GET', 'engineer', TICKETS.alpha, list[1].AttachmentID);
  assert.equal(file.status, 200);
  assert.equal(file.text, 'log line');
  assert.match(file.headers.get('content-disposition'), /^attachment/);
  assert.match(file.headers.get('content-type'), /^text\/plain/);

  const alerts = await app.query("SELECT UserID FROM Notifications WHERE Type = 'attachment'");
  assert.deepEqual(alerts.map((row) => row.UserID), [USERS.engineer.id]);

  const stored = countStored();
  assert.equal((await send('DELETE', 'engineer', TICKETS.alpha, list[0].AttachmentID)).status, 403);
  assert.equal((await send('DELETE', 'client', TICKETS.alpha, list[0].AttachmentID)).status, 200);
  assert.equal((await send('DELETE', 'admin', TICKETS.alpha, list[1].AttachmentID)).status, 200);
  assert.equal(countStored(), stored - 2);
  assert.equal((await send('GET', 'client', TICKETS.alpha, list[0].AttachmentID)).status, 404);
});

test('the engineer and the Client who raised the ticket are told about new files, once per upload', async () => {
  const { client, engineer } = USERS;
  const cases = { engineer: [client.id], manager: [engineer.id, client.id], client: [engineer.id], taggedClient: [engineer.id, client.id] };
  for (const [as, expected] of Object.entries(cases)) {
    await app.query('DELETE FROM Notifications');
    const res = await uploadFiles(as, TICKETS.alpha, [['a.txt', 'a'], ['b.txt', 'b']]);
    assert.equal(res.status, 201, res.text);
    const told = await app.query("SELECT UserID, Message FROM Notifications WHERE Type = 'attachment' ORDER BY UserID");
    assert.deepEqual(told.map((row) => row.UserID), expected, `added by ${as}`);
    assert.match(told[0].Message, /^2 files were added/);
  }
});

test('only people who can open the ticket can use its files', async () => {
  const added = await uploadFiles('client', TICKETS.alpha, [['a.txt', 'private']]);
  const { id } = added.body.data[0];
  const stored = countStored();

  assert.equal((await app.request('GET', url(TICKETS.alpha, id))).status, 401);
  for (const as of ['betaClient', 'otherEngineer']) {
    assert.equal((await send('GET', as, TICKETS.alpha)).status, 403, as);
    assert.equal((await send('GET', as, TICKETS.alpha, id)).status, 403, as);
    assert.equal((await uploadFiles(as, TICKETS.alpha, [['b.txt', 'x']])).status, 403, as);
  }
  // Another ticket's address does not give access to the file.
  assert.equal((await send('GET', 'betaClient', TICKETS.beta, id)).status, 404);
  assert.equal((await send('DELETE', 'betaClient', TICKETS.beta, id)).status, 404);
  assert.equal(countStored(), stored);
});

test('unsupported, too large and too many files are refused and not kept', async () => {
  const stored = countStored();
  const refused = [
    [['page.html', '<script>']],
    [['ok.txt', 'fine'], ['run.exe', 'MZ']],
    [['big.txt', Buffer.alloc(10 * 1024 * 1024 + 1)]],
    Array.from({ length: 6 }, (_, i) => [`${i}.txt`, 'x']),
    [],
  ];
  for (const files of refused) {
    const res = await uploadFiles('client', TICKETS.alpha, files);
    assert.equal(res.status, 400, res.text);
    assert.ok(res.body.message);
  }
  await app.waitFor(() => countStored() === stored, 'refused files to be removed');
});
