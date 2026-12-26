const db = require('../config/database');
const { emitToUser } = require('../services/realtime');

const TYPE_GROUPS = {
  assigned: ['assigned', 'reassigned'],
  created: ['created'],
  commented: ['commented'],
  status_changed: ['status_changed'],
  attachment: ['attachment'],
  sla: ['sla_warning', 'sla_breach'],
  email: ['email'],
};
const EMAIL_STATUSES = ['SENT', 'FAILED', 'PENDING'];

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const toNumber = (value) => (/^\d{1,9}$/.test(text(value)) ? Number(value) : 0);
const escapeLike = (value) => value.replace(/[\\%_]/g, '\\$&');

/** Collects the conditions of a query together with their values. */
const createFilter = (sql, ...values) => {
  const filter = { where: sql, params: values };
  filter.add = (condition, ...more) => {
    filter.where += ` AND ${condition}`;
    filter.params.push(...more);
  };
  return filter;
};

/** Every word must be in one of the columns; `#12` finds exactly ticket 12. */
const addSearch = (filter, search, ticketColumn, columns) => {
  const value = text(search).slice(0, 200);
  const ticketId = value.match(/^#(\d{1,9})$/);
  if (ticketId) {
    filter.add(`${ticketColumn} = ?`, Number(ticketId[1]));
    return;
  }
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const like = columns.map((column) => `${column} LIKE ?`);
    filter.add(
      `(${[...like, `${ticketColumn} = ?`].join(' OR ')})`,
      ...columns.map(() => `%${escapeLike(word)}%`),
      toNumber(word)
    );
  }
};

/**
 * One part of a list, newest first. `before` is the ID of the last row already
 * shown: unlike page numbers, it skips nothing when rows are added or drop out.
 */
const readPart = async (req, { select, from, id, filter }) => {
  const limit = Math.min(Math.max(toNumber(req.query.limit) || 25, 1), 100);
  const before = toNumber(req.query.before);
  const { recordset: [{ total }] } = await db.query(
    `SELECT COUNT(*) AS total ${from} WHERE ${filter.where}`, filter.params
  );
  const { recordset: rows } = await db.query(
    `${select} ${from} WHERE ${filter.where}${before ? ` AND ${id} < ?` : ''} ORDER BY ${id} DESC LIMIT ?`,
    [...filter.params, ...(before ? [before] : []), limit + 1]
  );
  return { data: rows.slice(0, limit), total, hasMore: rows.length > limit };
};

const FROM_NOTIFICATIONS = 'FROM Notifications n LEFT JOIN Tickets t ON t.TicketID = n.TicketID';

/** The user's own notifications, without those of tickets they can no longer open. */
const ownNotifications = ({ userId, role, companyId }) => {
  const filter = createFilter('n.UserID = ?', userId);
  if (role === 'Client') filter.add('(n.TicketID IS NULL OR t.CompanyID = ?)', companyId);
  if (role === 'Engineer') filter.add('(n.TicketID IS NULL OR t.AssignedTo = ?)', userId);
  return filter;
};

const countUnread = async (req) => {
  const { where, params } = ownNotifications(req);
  const { recordset: [{ unread }] } = await db.query(
    `SELECT COUNT(*) AS unread ${FROM_NOTIFICATIONS} WHERE ${where} AND n.IsRead = 0`, params
  );
  return unread;
};

const failed = (res, err, message) => {
  console.error(`${message}:`, err);
  res.status(500).json({ message });
};

/** Query: search, type, read (read or unread), before, limit */
const listNotifications = async (req, res) => {
  try {
    const { search, type, read } = req.query;
    const filter = ownNotifications(req);
    addSearch(filter, search, 'n.TicketID', ['n.Title', 'n.Message']);
    if (text(type)) filter.add('n.Type IN (?)', Object.hasOwn(TYPE_GROUPS, type) ? TYPE_GROUPS[type] : ['']);
    if (read === 'unread') filter.add('n.IsRead = 0');
    if (read === 'read') filter.add('n.IsRead = 1');

    const [part, unread] = await Promise.all([
      readPart(req, {
        select: 'SELECT n.NotificationID, n.TicketID, n.Type, n.Title, n.Message, n.IsRead, n.CreatedAt',
        from: FROM_NOTIFICATIONS,
        id: 'n.NotificationID',
        filter,
      }),
      countUnread(req),
    ]);
    res.json({ ...part, unread });
  } catch (err) {
    failed(res, err, 'Failed to fetch notifications');
  }
};

const getUnreadCount = async (req, res) => {
  try {
    res.json({ unreadCount: await countUnread(req) });
  } catch (err) {
    failed(res, err, 'Failed to fetch unread count');
  }
};

const markAsRead = async (req, res) => {
  try {
    const { 0: result } = await db.query(
      'UPDATE Notifications SET IsRead = 1, ReadAt = NOW() WHERE NotificationID = ? AND UserID = ?',
      [req.params.notificationId, req.userId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: 'Notification not found' });
    emitToUser(req.userId, 'notifications:changed');
    res.json({ success: true });
  } catch (err) {
    failed(res, err, 'Failed to mark notification as read');
  }
};

const markAllAsRead = async (req, res) => {
  try {
    await db.query(
      'UPDATE Notifications SET IsRead = 1, ReadAt = NOW() WHERE UserID = ? AND IsRead = 0', [req.userId]
    );
    emitToUser(req.userId, 'notifications:changed');
    res.json({ success: true });
  } catch (err) {
    failed(res, err, 'Failed to mark notifications as read');
  }
};

/** Emails sent to the user. Query: search, status, before, limit */
const listEmails = async (req, res) => {
  try {
    const { search, status } = req.query;
    const filter = createFilter('e.RecipientEmail IN (SELECT Email FROM Users WHERE UserID = ?)', req.userId);
    addSearch(filter, search, 'e.TicketID', ['e.Subject', "IFNULL(t.Title, '')"]);
    if (EMAIL_STATUSES.includes(status)) filter.add('e.Status = ?', status);

    res.json(await readPart(req, {
      select: `SELECT e.NotificationID AS EmailNotificationID, e.TicketID, e.TemplateType, e.RecipientEmail,
        e.Subject, e.Status, IFNULL(e.SentAt, e.CreatedAt) AS SentAt, t.Title AS TicketTitle`,
      from: 'FROM EmailNotifications e LEFT JOIN Tickets t ON t.TicketID = e.TicketID',
      id: 'e.NotificationID',
      filter,
    }));
  } catch (err) {
    failed(res, err, 'Failed to fetch email notifications');
  }
};

module.exports = { listNotifications, getUnreadCount, markAsRead, markAllAsRead, listEmails };
