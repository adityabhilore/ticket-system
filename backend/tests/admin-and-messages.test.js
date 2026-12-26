const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, COMPANIES, STATUS, TICKETS, USERS } = require('./helpers/testApp');

let app;
before(async () => { app = await startTestApp(); });
after(() => app?.stop());

const startConversation = async (as, otherUser) => {
  const res = await app.request('POST', '/api/messages/conversations', {
    token: app.tokens[as],
    body: { otherUserId: otherUser.id },
  });
  assert.equal(res.status, 200, res.text);
  return res.body.conversationId;
};
const sendMessage = (as, conversationId, body) =>
  app.request('POST', `/api/messages/${conversationId}`, { token: app.tokens[as], body });

test('the admin API is only for Admins', async () => {
  for (const url of ['stats', 'users', 'companies', 'tickets', 'sla', 'audit-logs', 'reports']) {
    assert.equal((await app.request('GET', `/api/admin/${url}`)).status, 401, url);
    for (const as of ['manager', 'engineer', 'client']) {
      const res = await app.request('GET', `/api/admin/${url}`, { token: app.tokens[as] });
      assert.equal(res.status, 403, `${url} as ${as}`);
    }
    const res = await app.request('GET', `/api/admin/${url}`, { token: app.tokens.admin });
    assert.equal(res.status, 200, `${url} as admin: ${res.text}`);
  }
});

test('Admins can create a company, and editing it keeps its status', async () => {
  const save = (as, method, url, body) =>
    app.request(method, url, { token: app.tokens[as], body });

  const created = await save('admin', 'POST', '/api/companies', {
    name: 'Gamma', email: 'gamma@example.com',
  });
  assert.equal(created.status, 201);

  const url = `/api/companies/${COMPANIES.beta}`;
  const changes = { name: 'Beta renamed', email: 'new@example.com' };
  assert.equal((await save('client', 'PUT', url, changes)).status, 403);
  assert.equal((await save('admin', 'PUT', url, changes)).status, 200);

  const [company] = await app.query('SELECT Name, Status FROM Companies WHERE CompanyID = ?', [
    COMPANIES.beta,
  ]);
  assert.deepEqual({ ...company }, { Name: 'Beta renamed', Status: 'Active' });
  assert.equal((await app.login(USERS.betaClient.email)).status, 200);
});

test('a company with an Admin cannot be deleted or made inactive', async () => {
  const send = (method, url, body, as = 'admin') => app.request(method, url, { token: app.tokens[as], body });
  for (const url of ['/api/companies', '/api/admin/companies']) {
    assert.equal((await send('DELETE', `${url}/${COMPANIES.support}`)).status, 403, url);
  }
  const inactive = { name: 'support', email: 'support@example.com', status: 'Inactive' };
  assert.equal((await send('PUT', `/api/companies/${COMPANIES.support}`, inactive, 'manager')).status, 403);
  assert.equal((await app.login(USERS.admin.email)).status, 200);

  // Other companies can still be deleted, together with their users
  for (const [url, id] of [['/api/companies', 50], ['/api/admin/companies', 51]]) {
    await app.query("INSERT INTO Companies (CompanyID, Name, Email, Status) VALUES (?, 'Old', ?, 'Active')", [id, `old${id}@example.com`]);
    await app.query(
      "INSERT INTO Users (UserID, Name, Email, PasswordHash, CompanyID, Role) VALUES (?, 'Old user', ?, '', ?, 'Client')",
      [id, `user${id}@example.com`, id]
    );
    const deleted = await send('DELETE', `${url}/${id}`);
    assert.equal(deleted.status, 200, deleted.text);
    const [user] = await app.query('SELECT IsDeleted FROM Users WHERE UserID = ?', [id]);
    assert.equal(user.IsDeleted, 1, url);
  }
});

test('product statistics load', async () => {
  const res = await app.request('GET', '/api/products/stats/overview', { token: app.tokens.admin });
  assert.equal(res.status, 200, res.text);
});

test('client tickets go to the least busy engineer, taking turns on a tie', async () => {
  await app.query(
    `INSERT INTO Users (UserID, Name, Email, PasswordHash, CompanyID, Role, IsDeleted)
     VALUES (99, 'Deleted engineer', 'deleted@example.com', '', ?, 'Engineer', 1)`,
    [COMPANIES.support]
  );

  const [{ PriorityID: priorityId }] = await app.query('SELECT PriorityID FROM Priority LIMIT 1');
  const assigned = [];
  for (let i = 0; i < 4; i += 1) {
    const res = await app.request('POST', '/api/tickets', {
      token: app.tokens.client,
      body: { title: 'Assignment test', description: 'Test', priorityId },
    });
    assert.equal(res.status, 200, res.text);

    const { ticketId } = res.body;
    const [ticket] = await app.query(
      'SELECT AssignedTo, StatusID FROM Tickets WHERE TicketID = ?', [ticketId]
    );
    assert.equal(ticket.StatusID, STATUS.IN_PROGRESS);
    const notified = await app.query(
      "SELECT UserID FROM Notifications WHERE TicketID = ? AND Type = 'assigned'", [ticketId]
    );
    assert.deepEqual(notified.map((row) => row.UserID), [ticket.AssignedTo]);
    assigned.push(ticket.AssignedTo);
  }

  // engineer starts with 2 open tickets and otherEngineer with none.
  const { engineer, otherEngineer } = USERS;
  assert.deepEqual(assigned, [otherEngineer.id, otherEngineer.id, engineer.id, otherEngineer.id]);
});

test('people only see emails sent to them', async () => {
  for (const user of [USERS.client, USERS.betaClient]) {
    await app.query(
      `INSERT INTO EmailNotifications
         (TicketID, TemplateType, RecipientEmail, RecipientName, RecipientRole, Subject, EmailBody, Status, ErrorMessage, SentAt)
       VALUES (?, 'TICKET_CREATED', ?, 'Name', ?, 'Subject', 'Body', 'SENT', '', NOW())`,
      [TICKETS.alpha, user.email, user.role]
    );
  }
  const res = await app.request('GET', '/api/auth/emails?page=1&limit=25', {
    token: app.tokens.client,
  });
  assert.equal(res.status, 200);
  const recipients = new Set(res.body.data.map((email) => email.RecipientEmail));
  assert.deepEqual([...recipients], [USERS.client.email]);

  const total = async (query) =>
    (await app.request('GET', `/api/auth/emails?${query}`, { token: app.tokens.client })).body.total;
  assert.equal(await total('status=SENT&search=subject'), 1);
  assert.equal(await total('status=FAILED&search=subject'), 0);
});

test('notifications can be searched, filtered, read in parts and all marked as read', async () => {
  const list = async (query = '', as = 'manager') => {
    const res = await app.request('GET', `/api/auth/notifications${query}`, { token: app.tokens[as] });
    assert.equal(res.status, 200, res.text);
    return res.body;
  };
  const add = (user, type, title, message, ticketId = TICKETS.alpha) => app.query(
    'INSERT INTO Notifications (UserID, TicketID, Type, Title, Message, IsRead, CreatedAt) VALUES (?, ?, ?, ?, ?, 0, NOW())',
    [user.id, ticketId, type, title, message]
  );
  await app.query('DELETE FROM Notifications');
  for (let i = 1; i <= 30; i += 1) await add(USERS.manager, 'commented', `Reply ${i}`, 'on ticket: Printer');
  await add(USERS.manager, 'sla_breach', 'SLA Deadline Missed', '100% late', TICKETS.beta);
  await add(USERS.manager, 'reassigned', 'Ticket Reassigned', 'Shop is slow');
  await add(USERS.client, 'commented', 'For the client', 'on ticket: Printer');
  await add(USERS.client, 'commented', 'Of another company', 'on ticket: Printer', TICKETS.beta);

  const first = await list();
  assert.deepEqual([first.data.length, first.total, first.hasMore, first.unread], [25, 32, true, 32]);
  const rest = await list(`?before=${first.data[24].NotificationID}`);
  assert.deepEqual([rest.data.length, rest.hasMore, rest.total], [7, false, 32]);
  assert.equal(new Set([...first.data, ...rest.data].map((row) => row.NotificationID)).size, 32);

  // Finds rows that are not in the first part
  assert.equal((await list('?search=reply%202')).total, 12); // 2, 12, 20 to 29
  assert.equal((await list(`?search=%23${TICKETS.beta}`)).total, 1);
  assert.equal((await list('?search=%25')).total, 1); // a real percent sign, not "anything"
  assert.equal((await list('?type=sla')).total, 1);
  assert.equal((await list('?type=assigned')).total, 1);
  assert.equal((await list('?type=unknown')).total, 0);
  assert.deepEqual((await list('', 'client')).data.map((row) => row.Title), ['For the client']);

  const mark = (path) => app.request('PUT', `/api/auth/notifications/${path}`, { token: app.tokens.manager });
  const [clientRow] = (await list('', 'client')).data;
  assert.equal((await mark(`${clientRow.NotificationID}/read`)).status, 404);
  assert.equal((await mark(`${first.data[0].NotificationID}/read`)).status, 200);
  assert.deepEqual([(await list('?read=read')).total, (await list('?read=unread')).total], [1, 31]);
  assert.equal((await mark('read')).status, 200);
  assert.deepEqual([(await list()).unread, (await list('?read=unread')).total], [0, 0]);
  assert.equal((await list('', 'client')).unread, 1); // other people's stay unread
});

test('chat messages are only for the people in the conversation', async () => {
  const conversationId = await startConversation('admin', USERS.manager);
  assert.equal((await sendMessage('admin', conversationId, { messageText: 'Hello' })).status, 200);
  assert.equal((await sendMessage('client', conversationId, { messageText: 'Hi' })).status, 403);

  const read = (as) =>
    app.request('GET', `/api/messages/${conversationId}`, { token: app.tokens[as] });
  assert.equal((await read('manager')).body.data[0].MessageText, 'Hello');
  assert.equal((await read('client')).status, 403);
});

test('messages sent in the same second keep their order', async () => {
  const conversationId = await startConversation('admin', USERS.engineer);
  const texts = ['one', 'two', 'three', 'four'];
  for (const messageText of texts) await sendMessage('admin', conversationId, { messageText });
  await app.query("UPDATE Messages SET CreatedAt = '2026-01-01 10:00:00' WHERE ConversationID = ?", [conversationId]);

  const get = async (url) => (await app.request('GET', url, { token: app.tokens.engineer })).body.data;
  const list = await get('/api/messages/conversations');
  assert.equal(list.find((chat) => chat.ConversationID === conversationId).LastMessage, 'four');
  assert.deepEqual((await get(`/api/messages/${conversationId}`)).map((msg) => msg.MessageText), texts);
});

test('chat files are only for the people in the conversation', async () => {
  const form = new FormData();
  form.append('file', new Blob(['file content'], { type: 'text/plain' }), 'note.txt');
  const upload = await app.request('POST', '/api/messages/upload', {
    token: app.tokens.admin,
    body: form,
  });
  assert.equal(upload.status, 200, upload.text);

  const { fileUrl } = upload.body.data;
  const fileName = fileUrl.split('/').pop();
  app.trackChatFile(fileName);

  const conversationId = await startConversation('admin', USERS.manager);
  const attachment = { attachmentFileUrl: fileUrl, attachmentFileName: 'note.txt' };
  assert.equal((await sendMessage('admin', conversationId, attachment)).status, 200);

  const open = (as, name = fileName) =>
    app.request('GET', `/api/messages/files/${name}`, { token: app.tokens[as] });
  assert.equal((await open('manager')).text, 'file content');
  assert.equal((await open('client')).status, 404);
  assert.equal((await open(null)).status, 401);
  assert.equal((await open('admin', '..%2F..%2F.env')).status, 404);
  assert.equal((await app.request('GET', fileUrl)).status, 404, 'no public link');

  // An outsider who knows the file name cannot get access by sending it themselves.
  const ownConversation = await startConversation('client', USERS.admin);
  assert.equal((await sendMessage('client', ownConversation, attachment)).status, 403);
  const forged = { messageText: `[ATTACHMENT]${JSON.stringify({ fileUrl })}` };
  assert.equal((await sendMessage('client', ownConversation, forged)).status, 400);
  assert.equal((await open('client')).status, 404);
});
