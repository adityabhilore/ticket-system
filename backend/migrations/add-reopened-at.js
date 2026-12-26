/**
 * ReopenedAt: when a solved ticket was last reopened. Its deadline counts from then.
 * Safe to run more than once. Existing tickets keep their deadline.
 * Uses the database configured in backend/.env.
 *
 * Usage (from backend/): node migrations/add-reopened-at.js
 */
const { query, closeConnection } = require('../config/database');

async function migrate() {
  const column = await query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = DATABASE() AND LOWER(table_name) = 'tickets' AND column_name = 'ReopenedAt'`
  );
  if (column.recordset.length === 0) {
    await query('ALTER TABLE Tickets ADD COLUMN ReopenedAt DATETIME NULL AFTER ResolvedAt');
  }
  console.log('Migration complete: reopened tickets now get a new deadline.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
