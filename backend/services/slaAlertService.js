const { query } = require('../config/database');
const { sendEmail } = require('./emailService');
const { createNotification } = require('./inAppNotificationService');

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const WARNING = 75;
const URGENT = 90;
const BREACHED = 100;

// The clock is not alerted on while a ticket waits for the client (On Hold).
const SILENT_STATUSES = ['On Hold', 'Resolved', 'Closed'];

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
  ));

/** The highest alert a ticket has reached, or 0. */
const getAlertLevel = ({ SecondsUsed, SecondsAllowed, SecondsLeft }) => {
  if (SecondsLeft <= 0) return BREACHED;
  const used = (SecondsUsed / SecondsAllowed) * 100;
  if (used >= URGENT) return URGENT;
  if (used >= WARNING) return WARNING;
  return 0;
};

const formatTimeLeft = (seconds) => {
  const minutes = Math.max(1, Math.floor(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
};

/**
 * 75%: the engineer. 90%: managers too. Missed: admins too, who can reassign.
 * A ticket without an engineer goes to the managers from the first warning.
 */
const getRecipients = (ticket, level, staff) => {
  const engineer = staff.find(
    (user) => user.Role === 'Engineer' && user.UserID === ticket.AssignedTo
  );
  const roles = [];
  if (level >= URGENT || !engineer) roles.push('Manager');
  if (level >= BREACHED) roles.push('Admin');
  return [...(engineer ? [engineer] : []), ...staff.filter((user) => roles.includes(user.Role))];
};

const buildAlert = (ticket, level) => {
  const owner = ticket.EngineerName ? `Assigned to ${ticket.EngineerName}.` : 'Not assigned to anyone.';
  if (level === BREACHED) {
    return {
      type: 'sla_breach',
      title: 'SLA Deadline Missed',
      audit: 'SLA deadline missed',
      message: `Ticket #${ticket.TicketID} (${ticket.PriorityName}) has passed its deadline: ${ticket.Title}. ${owner}`,
      adminHint: ' Consider reassigning it.',
    };
  }
  return {
    type: 'sla_warning',
    title: level === URGENT ? 'SLA Deadline Very Close' : 'SLA Deadline Approaching',
    audit: `SLA warning: ${level}% of the time used`,
    message: `Ticket #${ticket.TicketID} (${ticket.PriorityName}) has ${formatTimeLeft(ticket.SecondsLeft)} left: ${ticket.Title}. ${owner}`,
    adminHint: '',
  };
};

const emailAlert = async (ticket, alert, user) => {
  const isAdmin = user.Role === 'Admin';
  const url = `${FRONTEND_URL}${isAdmin ? '/admin' : ''}/tickets/${ticket.TicketID}`;
  const color = alert.type === 'sla_breach' ? '#C0291F' : '#B45309';
  await sendEmail(
    user.Email,
    `${alert.title}: Ticket #${ticket.TicketID}`,
    `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1B1F33">
       <h2 style="color:${color}">${alert.title}</h2>
       <p>Hello ${escapeHtml(user.Name)},</p>
       <p>${escapeHtml(alert.message + (isAdmin ? alert.adminHint : ''))}</p>
       <p>Deadline: ${escapeHtml(new Date(ticket.SLADeadline).toLocaleString('en-IN'))}</p>
       <p><a href="${escapeHtml(url)}">Open the ticket</a></p>
     </div>`,
    alert.type.toUpperCase(),
    ticket.TicketID,
    user.Name,
    user.Role
  );
};

/**
 * Warn about tickets close to or past their deadline. Each level is sent once
 * per ticket, and again after it is reopened; if several were reached since the last run, only the highest is.
 *
 * @returns {number} how many tickets an alert was raised for
 */
const sendSlaAlerts = async () => {
  const { recordset: tickets } = await query(
    `SELECT t.TicketID, t.Title, t.AssignedTo, t.SLADeadline, t.SLAAlertLevel,
            p.Name AS PriorityName, e.Name AS EngineerName,
            TIMESTAMPDIFF(SECOND, COALESCE(t.ReopenedAt, t.CreatedAt), NOW()) AS SecondsUsed,
            TIMESTAMPDIFF(SECOND, COALESCE(t.ReopenedAt, t.CreatedAt), t.SLADeadline) AS SecondsAllowed,
            TIMESTAMPDIFF(SECOND, NOW(), t.SLADeadline) AS SecondsLeft
     FROM Tickets t
     JOIN Status s ON s.StatusID = t.StatusID
     JOIN Priority p ON p.PriorityID = t.PriorityID
     LEFT JOIN Users e ON e.UserID = t.AssignedTo
     WHERE t.SLAAlertLevel < ? AND s.Name NOT IN (?) AND IFNULL(t.IsDeleted, 0) = 0`,
    [BREACHED, SILENT_STATUSES]
  );
  const due = tickets
    .map((ticket) => ({ ticket, level: getAlertLevel(ticket) }))
    .filter(({ ticket, level }) => level > ticket.SLAAlertLevel);
  if (due.length === 0) return 0;

  const { recordset: staff } = await query(
    `SELECT UserID, Name, Email, Role FROM Users
     WHERE Role IN ('Engineer', 'Manager', 'Admin') AND IFNULL(IsDeleted, 0) = 0`
  );

  const emails = [];
  let raised = 0;
  for (const { ticket, level } of due) {
    try {
      // Claim the alert first, so two runs at once cannot both send it.
      // UpdatedAt is kept: an alert is not an edit of the ticket.
      const claimed = await query(
        `UPDATE Tickets
         SET SLAAlertLevel = ?, IsOverdue = IF(? = ${BREACHED}, 1, IsOverdue), UpdatedAt = UpdatedAt
         WHERE TicketID = ? AND SLAAlertLevel < ?`,
        [level, level, ticket.TicketID, level]
      );
      if (claimed[0].affectedRows === 0) continue;
      raised += 1;

      const alert = buildAlert(ticket, level);
      await query('INSERT INTO AuditLogs (TicketID, UserId, Action) VALUES (?, NULL, ?)', [
        ticket.TicketID,
        alert.audit,
      ]);
      for (const user of getRecipients(ticket, level, staff)) {
        await createNotification({
          userId: user.UserID,
          ticketId: ticket.TicketID,
          type: alert.type,
          title: alert.title,
          message: alert.message + (user.Role === 'Admin' ? alert.adminHint : ''),
        });
        emails.push({ ticket, alert, user });
      }
    } catch (err) {
      console.error(`SLA alert failed for ticket #${ticket.TicketID}:`, err.message);
    }
  }

  // Emails go last: a slow mail server must not delay the in-app alerts.
  for (const { ticket, alert, user } of emails) {
    try {
      await emailAlert(ticket, alert, user);
    } catch (err) {
      console.error(`SLA email failed for ticket #${ticket.TicketID}:`, err.message);
    }
  }
  return raised;
};

module.exports = { sendSlaAlerts };
