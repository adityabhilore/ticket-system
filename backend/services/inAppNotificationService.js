const { query } = require('../config/database');
const { emitToUser } = require('./realtime');

/** Add a notification and tell the user's open pages about it. */
const createNotification = async ({ userId, ticketId, type, title, message, inboundEmailId = null }) => {
  if (!userId) return; // for example, a ticket without an engineer

  await query(
    `INSERT INTO Notifications (UserID, TicketID, Type, Title, Message, InboundEmailID, IsRead, CreatedAt)
     VALUES (?, ?, ?, ?, ?, ?, 0, NOW())`,
    [userId, ticketId, type, title, message, inboundEmailId]
  );
  emitToUser(userId, 'notifications:changed');
};

module.exports = { createNotification };
