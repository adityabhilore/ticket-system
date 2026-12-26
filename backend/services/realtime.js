const { Server } = require('socket.io');
const { verifyTokenUtil } = require('../utils/auth');

/**
 * Live updates. Events only say that something changed; the browser then loads
 * the data from the API, so access rules stay in one place.
 *
 *   notifications:changed  the user's notifications were added or read
 *   messages:new           { conversationId } a chat has a new message
 *   messages:read          { conversationId } the user has read a chat
 */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

let io = null;

const roomOf = (userId) => `user:${userId}`;

const startRealtime = (httpServer) => {
  io = new Server(httpServer, { cors: { origin: '*' } });

  io.use((socket, next) => {
    const user = verifyTokenUtil(socket.handshake.auth?.token);
    if (!user) return next(new Error('Unauthorized'));
    socket.data.user = user;
    return next();
  });

  io.on('connection', (socket) => {
    const { userId, exp } = socket.data.user;
    socket.join(roomOf(userId));

    // A connection must not outlive the login it was opened with.
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.min(exp * 1000 - Date.now(), MAX_TIMEOUT_MS)
    );
    socket.on('disconnect', () => clearTimeout(expiry));
  });
};

/** Does nothing when no server is running, for example in scripts. */
const emitToUser = (userId, event, payload = {}) => {
  io?.to(roomOf(userId)).emit(event, payload);
};

/** Open connections would otherwise keep the server from shutting down. */
const stopRealtime = () => io?.disconnectSockets(true);

module.exports = { startRealtime, stopRealtime, emitToUser };
