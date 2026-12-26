/**
 * ResolvedAt: when a ticket was solved, for the reports. Safe to run more than once.
 * Uses the database configured in backend/.env.
 *
 * Usage (from backend/): node migrations/add-resolved-at.js
 */
const { query, closeConnection } = require('../config/database');

const FINISHED = ['Resolved', 'Closed'];

async function migrate() {
  const column = await query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = DATABASE() AND LOWER(table_name) = 'tickets' AND column_name = 'ResolvedAt'`
  );
  if (column.recordset.length === 0) {
    await query('ALTER TABLE Tickets ADD COLUMN ResolvedAt DATETIME NULL AFTER UpdatedAt');
  }

  // Finished tickets without a time: the last time the activity log shows them becoming
  // finished (Resolved to Closed does not count), or else their last update.
  // UpdatedAt is kept: this is not an edit of the ticket.
  const { recordset: tickets } = await query(
    `SELECT t.TicketID,
            (SELECT MAX(al.CreatedAt) FROM AuditLogs al
             WHERE al.TicketID = t.TicketID AND al.Action = 'Status changed'
               AND al.NewValue IN (?) AND IFNULL(al.OldValue, '') NOT IN (?)) AS SolvedAt
     FROM Tickets t
     JOIN Status s ON s.StatusID = t.StatusID
     WHERE t.ResolvedAt IS NULL AND s.Name IN (?)`,
    [FINISHED, FINISHED, FINISHED]
  );
  for (const { TicketID, SolvedAt } of tickets) {
    await query(
      'UPDATE Tickets SET ResolvedAt = COALESCE(?, UpdatedAt), UpdatedAt = UpdatedAt WHERE TicketID = ?',
      [SolvedAt, TicketID]
    );
  }
  const fromLog = tickets.filter((ticket) => ticket.SolvedAt).length;
  console.log(`Solved time filled in: ${fromLog} from the activity log, ${tickets.length - fromLog} from the last update.`);
  console.log('Migration complete: tickets now keep the time they were solved.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
