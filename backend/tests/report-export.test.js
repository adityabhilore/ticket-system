const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { unzipSync, strFromU8 } = require('fflate');
const { startTestApp, COMPANIES, STATUS, TICKETS, USERS } = require('./helpers/testApp');

const HINDI = 'प्रिंटर काम नहीं कर रहा';
const FORMULA = '=HYPERLINK("http://example.com","click")';

let app;
before(async () => {
  app = await startTestApp();
  await app.query('UPDATE Tickets SET Title = ? WHERE TicketID = ?', [HINDI, TICKETS.alpha]);
  await app.query('UPDATE Tickets SET Title = ? WHERE TicketID = ?', [FORMULA, TICKETS.beta]);
});
after(() => app?.stop());

const download = async (as, params) => {
  const res = await fetch(`${app.origin}/api/reports/export?${new URLSearchParams(params)}`, {
    headers: as ? { Authorization: `Bearer ${app.tokens[as]}` } : {},
  });
  return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
};

/** The sheets of a workbook as { name: rows }, each cell its text or number. */
const readExcel = async (as, params = {}) => {
  const res = await download(as, { format: 'xlsx', ...params });
  assert.equal(res.status, 200);
  const files = unzipSync(res.bytes);
  const xml = (name) => strFromU8(files[name]);
  const decode = (value) =>
    value.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const texts = (value) => decode([...value.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => match[1]).join(''));
  const shared = files['xl/sharedStrings.xml']
    ? [...xml('xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map((match) => texts(match[1]))
    : [];

  const names = [...xml('xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((match) => match[1]);
  return Object.fromEntries(names.map((name, index) => {
    const sheet = xml(`xl/worksheets/sheet${index + 1}.xml`);
    assert.ok(!sheet.includes('<f>'), `${name} has no formulas`);
    const rows = [...sheet.matchAll(/<row [^>]*?(?:\/>|>(.*?)<\/row>)/gs)].map(([, row = '']) =>
      [...row.matchAll(/<c ([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map(([, attributes, cell = '']) => {
        const value = cell.match(/<v>(.*?)<\/v>/)?.[1];
        if (attributes.includes('t="s"')) return shared[Number(value)];
        return value === undefined ? texts(cell) : Number(value);
      }));
    return [name, rows];
  }));
};

const figure = (sheets, label) => sheets.Summary.find((row) => row[0] === label)[1];
const titles = (sheets) => sheets.Tickets.slice(1).map((row) => row[1]).sort();

test('only signed-in Clients, Managers and Admins can download the report', async () => {
  assert.equal((await download(null, { format: 'pdf' })).status, 401);
  assert.equal((await download('engineer', { format: 'pdf' })).status, 403);
});

test('both formats download as real files', async () => {
  for (const as of ['client', 'manager', 'admin']) {
    const pdf = await download(as, { format: 'pdf', timeZone: 'Asia/Kolkata' });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.match(pdf.headers.get('content-disposition'), /ticket-report\.pdf/);
    assert.equal(strFromU8(pdf.bytes.slice(0, 5)), '%PDF-');

    const excel = await download(as, { format: 'xlsx' });
    assert.match(excel.headers.get('content-type'), /spreadsheetml\.sheet/);
    assert.match(excel.headers.get('content-disposition'), /ticket-report\.xlsx/);
  }
});

test('a Client gets only their own company, whatever they ask for', async () => {
  const sheets = await readExcel('client', { companyId: COMPANIES.beta });
  assert.deepEqual(Object.keys(sheets), ['Summary', 'Tickets']);
  assert.equal(figure(sheets, 'Company'), 'alpha');
  assert.equal(figure(sheets, 'Total tickets'), 1);
  assert.deepEqual(titles(sheets), [HINDI]);
  assert.ok(!JSON.stringify(sheets).includes('beta'));
});

test('Managers and Admins get every company, with text kept as text', async () => {
  for (const as of ['manager', 'admin']) {
    const sheets = await readExcel(as);
    assert.deepEqual(Object.keys(sheets), ['Summary', 'Companies', 'Engineers', 'Tickets']);
    assert.deepEqual(titles(sheets), [FORMULA, HINDI].sort());
    assert.deepEqual(sheets.Companies.slice(1).map((row) => row.slice(0, 2)), [['alpha', 1], ['beta', 1], ['support', 0]]);
    assert.deepEqual(sheets.Engineers.slice(1).map((row) => row.slice(0, 2)), [['engineer', 2], ['otherEngineer', 0]]);
  }
});

test('the figures match the Reports page', async () => {
  await app.query(
    `UPDATE Tickets SET StatusID = ?, ResolvedAt = NOW(), SLADeadline = DATE_ADD(NOW(), INTERVAL 1 HOUR)
     WHERE TicketID = ?`, [STATUS.CLOSED, TICKETS.alpha]);
  await app.query('UPDATE Tickets SET SLADeadline = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE TicketID = ?', [TICKETS.beta]);

  const { data } = (await app.request('GET', '/api/reports/sla', { token: app.tokens.manager })).body;
  const sheets = await readExcel('manager');
  assert.equal(figure(sheets, 'Total tickets'), Number(data.TotalTickets));
  assert.equal(figure(sheets, 'Resolved or closed'), Number(data.CompletedTickets));
  assert.equal(figure(sheets, 'Overdue now'), Number(data.OverdueCount));
  assert.equal(figure(sheets, 'Finished on time') * 100, data.SLAPercentage);
  assert.equal(figure(sheets, 'Overdue now'), 1);
});

test('days limits the tickets, and dates use the time zone of the reader', async () => {
  const [{ TicketID: id }] = await app.query('SELECT TicketID FROM Tickets WHERE TicketID = ?', [TICKETS.alpha]);
  await app.query('UPDATE Tickets SET CreatedAt = DATE_SUB(NOW(), INTERVAL 10 DAY) WHERE TicketID = ?', [id]);
  assert.equal(figure(await readExcel('client', { days: 7 }), 'Total tickets'), 0);
  assert.equal(figure(await readExcel('client', { days: 30 }), 'Total tickets'), 1);

  const created = async (timeZone) => (await readExcel('client', { timeZone })).Tickets[1][7];
  const hours = ((await created('Asia/Kolkata')) - (await created('UTC'))) * 24;
  assert.ok(Math.abs(hours - 5.5) < 0.001, `India is 5.5 hours ahead, got ${hours}`);
});

test('deleted tickets are left out', async () => {
  await app.query('UPDATE Tickets SET IsDeleted = 1 WHERE CreatedBy = ?', [USERS.betaClient.id]);
  assert.equal(figure(await readExcel('admin'), 'Total tickets'), 1);
});

test('bad options are refused with a clear message', async () => {
  for (const params of [
    {}, { format: 'csv' }, { format: 'constructor' },
    { format: 'pdf', days: '0' }, { format: 'pdf', days: '7 OR 1=1' }, { format: 'pdf', timeZone: 'Nowhere/City' },
  ]) {
    const res = await download('manager', params);
    assert.equal(res.status, 400, JSON.stringify(params));
    assert.ok(JSON.parse(strFromU8(res.bytes)).message);
  }
});
