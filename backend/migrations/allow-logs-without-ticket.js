/**
 * Lets an audit log exist without a ticket, for changes to settings such as the SLA hours.
 * Safe to run more than once. Existing logs do not change.
 * Uses the database configured in backend/.env.
 *
 * Usage (from backend/): node migrations/allow-logs-without-ticket.js
 */
const { query, closeConnection } = require('../config/database');

async function migrate() {
  await query('ALTER TABLE AuditLogs MODIFY TicketID INT NULL');
  console.log('Migration complete: changes to settings can now be logged.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
