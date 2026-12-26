const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { startTestApp } = require('./helpers/testApp');
const { getAllowedOrigins, isAllowedOrigin } = require('../config/allowedOrigins');

const SITE = 'https://tickets.example.com';
const OTHER_SITE = 'https://other.example.com';

let app;
const sockets = [];
before(async () => { app = await startTestApp({ NODE_ENV: 'production', FRONTEND_URL: `${SITE}/` }); });
after(async () => {
  sockets.forEach((socket) => socket.disconnect());
  await app?.stop();
});

test('only the frontend and the listed websites are allowed when live', () => {
  const live = getAllowedOrigins({
    NODE_ENV: 'production',
    FRONTEND_URL: `${SITE}/`,
    CORS_ORIGIN: 'https://www.example.com, https://example.com',
  });
  assert.deepEqual(live, [SITE, 'https://www.example.com', 'https://example.com']);
  assert.equal(isAllowedOrigin('http://localhost:3000', live), false);
  assert.equal(isAllowedOrigin(`${SITE}.evil.com`, live), false);
  assert.equal(isAllowedOrigin(undefined, live), true);
});

test('localhost is allowed during development, but not lookalikes', () => {
  const local = getAllowedOrigins({ NODE_ENV: 'development' });
  assert.equal(isAllowedOrigin('http://localhost:5173', local), true);
  assert.equal(isAllowedOrigin('http://localhost.evil.com', local), false);
  assert.equal(isAllowedOrigin(OTHER_SITE, local), false);
});

test('an address without https:// is reported', () => {
  assert.throws(() => getAllowedOrigins({ FRONTEND_URL: 'tickets.example.com' }), /not a full address/);
});

test('browsers may use the API only from the frontend', async () => {
  const preflight = async (origin) => {
    const res = await fetch(`${app.origin}/api/tickets`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization',
      },
    });
    return res.headers.get('access-control-allow-origin');
  };
  assert.equal(await preflight(SITE), SITE);
  assert.equal(await preflight(OTHER_SITE), null);
  assert.equal(await preflight('http://localhost:3000'), null);
});

test('live updates connect only from the frontend', async () => {
  const connects = (origin, transport) =>
    new Promise((resolve) => {
      const socket = io(app.origin, {
        auth: { token: app.tokens.client },
        extraHeaders: { Origin: origin },
        transports: [transport],
        forceNew: true,
        reconnection: false,
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(true));
      socket.once('connect_error', () => resolve(false));
    });
  for (const transport of ['websocket', 'polling']) {
    assert.equal(await connects(SITE, transport), true, transport);
    assert.equal(await connects(OTHER_SITE, transport), false, transport);
  }
});
