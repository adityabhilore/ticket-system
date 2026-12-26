/**
 * Starts the real server against a temporary database.
 *
 * The database is created with the table structure of the one in backend/.env,
 * filled with made-up users and tickets, and dropped afterwards. Nothing in the
 * original database changes, and outgoing email is disabled.
 */
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const mysql = require('mysql2/promise');
const { hashPassword } = require('../../utils/auth');

const BACKEND_DIR = path.join(__dirname, '..', '..');
const CHAT_DIR = path.join(BACKEND_DIR, 'uploads', 'chat');
const TICKET_FILES_DIR = path.join(BACKEND_DIR, 'uploads', 'tickets');
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];
const LOOKUP_TABLES = ['status', 'priority', 'emailtemplates'];

const PASSWORD = 'test-password-1';
const STATUS = { OPEN: 1, IN_PROGRESS: 2, ON_HOLD: 3, RESOLVED: 4, CLOSED: 5, REOPENED: 6 };

const COMPANIES = { support: 1, alpha: 2, beta: 3 };
const USERS = {
  admin: { id: 1, role: 'Admin', companyId: COMPANIES.support, email: 'admin@example.com' },
  manager: { id: 2, role: 'Manager', companyId: COMPANIES.support, email: 'manager@example.com' },
  engineer: { id: 3, role: 'Engineer', companyId: COMPANIES.support, email: 'engineer@example.com' },
  otherEngineer: { id: 4, role: 'Engineer', companyId: COMPANIES.support, email: 'engineer2@example.com' },
  client: { id: 5, role: 'Client', companyId: COMPANIES.alpha, email: 'client.alpha@gmail.com' },
  taggedClient: { id: 6, role: 'Client', companyId: COMPANIES.alpha, email: 'client.alpha+two@gmail.com' },
  betaClient: { id: 7, role: 'Client', companyId: COMPANIES.beta, email: 'client.beta@example.com' },
};
// Assigned to `engineer`, created by `client` / `betaClient`.
const TICKETS = { alpha: 1, beta: 2 };

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const createDatabase = async (db, name, source) => {
  await db.query('CREATE DATABASE ??', [name]);
  const [tables] = await db.query(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = ? AND table_type = 'BASE TABLE'`,
    [source]
  );
  if (tables.length === 0) throw new Error(`No tables found in database "${source}"`);

  for (const table of tables) {
    await db.query('CREATE TABLE ??.?? LIKE ??.??', [name, table.name, source, table.name]);
    if (LOOKUP_TABLES.includes(table.name.toLowerCase())) {
      await db.query('INSERT INTO ??.?? SELECT * FROM ??.??', [name, table.name, source, table.name]);
    }
  }
  await db.query('USE ??', [name]);
};

const seed = async (db) => {
  for (const [name, id] of Object.entries(COMPANIES)) {
    await db.query(
      "INSERT INTO Companies (CompanyID, Name, Email, Status) VALUES (?, ?, ?, 'Active')",
      [id, name, `${name}@example.com`]
    );
  }

  const passwordHash = await hashPassword(PASSWORD);
  for (const [name, user] of Object.entries(USERS)) {
    await db.query(
      'INSERT INTO Users (UserID, Name, Email, PasswordHash, CompanyID, Role) VALUES (?, ?, ?, ?, ?, ?)',
      [user.id, name, user.email, passwordHash, user.companyId, user.role]
    );
  }

  const [[priority]] = await db.query('SELECT PriorityID FROM Priority LIMIT 1');
  for (const [id, creator] of [
    [TICKETS.alpha, USERS.client],
    [TICKETS.beta, USERS.betaClient],
  ]) {
    await db.query(
      `INSERT INTO Tickets
         (TicketID, Title, Description, CompanyID, CreatedBy, AssignedTo, PriorityID, StatusID, SLADeadline)
       VALUES (?, 'Test ticket', 'Test', ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))`,
      [id, creator.companyId, creator.id, USERS.engineer.id, priority.PriorityID, STATUS.IN_PROGRESS]
    );
  }
};

const startTestApp = async () => {
  require('dotenv').config({ path: path.join(BACKEND_DIR, '.env') });
  const { DB_HOST = 'localhost', DB_USER, DB_PASSWORD, DB_DATABASE, DB_PORT } = process.env;

  if (!LOCAL_HOSTS.includes(DB_HOST)) {
    throw new Error(`Tests only run against a local MySQL, but DB_HOST is "${DB_HOST}"`);
  }

  const dbName = `ticket_test_${crypto.randomBytes(6).toString('hex')}`;
  const db = await mysql.createConnection({
    host: DB_HOST,
    port: Number(DB_PORT) || 3306,
    user: DB_USER,
    password: DB_PASSWORD,
    allowPublicKeyRetrieval: true, // local MySQL only, checked above
  });

  let server;
  let created = false;
  let output = '';
  const chatFiles = [];

  const stop = async () => {
    if (server && server.exitCode === null) {
      const exited = new Promise((resolve) => server.once('exit', resolve));
      server.kill();
      await exited;
    }
    if (created) {
      const [files] = await db.query('SELECT FilePath FROM ??.Attachments', [dbName]).catch(() => [[]]);
      for (const { FilePath } of files) {
        fs.rmSync(path.join(TICKET_FILES_DIR, path.basename(FilePath)), { force: true });
      }
      await db.query('DROP DATABASE ??', [dbName]);
    }
    await db.end();
    for (const file of chatFiles) fs.rmSync(path.join(CHAT_DIR, file), { force: true });
  };

  try {
    await createDatabase(db, dbName, DB_DATABASE).finally(async () => {
      const [found] = await db.query(
        'SELECT 1 FROM information_schema.schemata WHERE schema_name = ?',
        [dbName]
      );
      created = found.length > 0;
    });
    await seed(db);

    const port = await getFreePort();
    const env = {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      DB_DATABASE: dbName,
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      // Nothing listens here, so no email can leave the machine.
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1',
      // Turns off reading the support inbox.
      GMAIL_CLIENT_ID: 'your-disabled-in-tests',
    };
    server = spawn(process.execPath, ['server.js'], { cwd: BACKEND_DIR, env });
    server.stdout.on('data', (chunk) => { output += chunk; });
    server.stderr.on('data', (chunk) => { output += chunk; });

    const origin = `http://localhost:${port}`;

    /** Send a request. `token` logs in; a FormData body is sent as an upload. */
    const request = async (method, url, { token, body } = {}) => {
      const isForm = body instanceof FormData;
      const res = await fetch(`${origin}${url}`, {
        method,
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(body && !isForm && { 'Content-Type': 'application/json' }),
        },
        body: body && !isForm ? JSON.stringify(body) : body,
      });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch (err) {
        // Not JSON, for example a file download
      }
      return { status: res.status, headers: res.headers, text, body: json };
    };

    const waitFor = async (check, what) => {
      for (let i = 0; i < 100; i += 1) {
        const result = await check();
        if (result) return result;
        if (server.exitCode !== null) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(`Timed out waiting for ${what}. Server output:\n${output.slice(-2000)}`);
    };

    await waitFor(
      () => request('GET', '/api/health').then((res) => res.status === 200, () => false),
      'the server to start'
    );

    const login = (email, password = PASSWORD) =>
      request('POST', '/api/auth/login', { body: { email, password } });

    const tokens = {};
    for (const [name, user] of Object.entries(USERS)) {
      const res = await login(user.email);
      if (res.status !== 200) throw new Error(`Login failed for ${name}: ${res.text}`);
      tokens[name] = res.body.data.token;
    }

    /** Run the SLA check now instead of waiting for its schedule. */
    const runSlaCheck = async () => {
      const script = `require('./services/slaAlertService').sendSlaAlerts()
        .then(() => process.exit(0), (err) => { console.error(err); process.exit(1); })`;
      const job = spawn(process.execPath, ['-e', script], { cwd: BACKEND_DIR, env });
      let jobOutput = '';
      job.stdout.on('data', (chunk) => { jobOutput += chunk; });
      job.stderr.on('data', (chunk) => { jobOutput += chunk; });
      const code = await new Promise((resolve) => job.once('close', resolve));
      if (code !== 0) throw new Error(`SLA check failed:\n${jobOutput}`);
    };

    return {
      origin,
      runSlaCheck,
      request,
      login,
      tokens,
      waitFor,
      stop,
      query: async (sql, params) => (await db.query(sql, params))[0],
      getOutput: () => output,
      trackChatFile: (file) => chatFiles.push(file),
    };
  } catch (err) {
    await stop();
    throw err;
  }
};

module.exports = { startTestApp, COMPANIES, PASSWORD, STATUS, TICKETS, USERS };
