const { query } = require('../config/database');

const FINISHED = ['Resolved', 'Closed'];

/**
 * Puts a solved ticket back to work, with the full time of its priority from now
 * and new SLA warnings. Every way to reopen a ticket goes through here.
 *
 * @param {string} options.to the new status
 * @param {string[]} options.from does nothing if the ticket is in any other status
 * @returns {boolean} false if nothing was changed
 */
const reopenTicket = async (ticketId, { to = 'Reopened', from = FINISHED } = {}) => {
  const result = await query(
    `UPDATE Tickets t
     JOIN Status current ON current.StatusID = t.StatusID
     JOIN Priority p ON p.PriorityID = t.PriorityID
     SET t.StatusID = (SELECT StatusID FROM Status WHERE Name = ?),
         t.ReopenedAt = NOW(),
         t.SLADeadline = DATE_ADD(NOW(), INTERVAL p.SLAHours HOUR),
         t.SLAAlertLevel = 0,
         t.IsOverdue = 0,
         t.ResolvedAt = NULL,
         t.ReopenToken = NULL,
         t.ReopenTokenExp = NULL,
         t.UpdatedAt = NOW()
     WHERE t.TicketID = ? AND current.Name IN (?) AND IFNULL(t.IsDeleted, 0) = 0`,
    [to, ticketId, from]
  );
  return result[0].affectedRows > 0;
};

module.exports = { FINISHED, reopenTicket };
