/**
 * SLA alerts and ticket attachments. Safe to run more than once.
 * Uses the database configured in backend/.env.
 *
 * Usage (from backend/): node migrations/add-sla-alerts-and-attachments.js
 */
const { query, closeConnection } = require('../config/database');

const hasColumn = async (table, column) => {
  const result = await query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = DATABASE() AND LOWER(table_name) = LOWER(?) AND column_name = ?`,
    [table, column]
  );
  return result.recordset.length > 0;
};

async function migrate() {
  if (!(await hasColumn('Tickets', 'SLAAlertLevel'))) {
    await query('ALTER TABLE Tickets ADD COLUMN SLAAlertLevel TINYINT NOT NULL DEFAULT 0');
    // Tickets that are already late must not all send alerts on the first run.
    // UpdatedAt is kept, because reports use it.
    const result = await query(
      `UPDATE Tickets SET SLAAlertLevel = 100, UpdatedAt = UpdatedAt WHERE SLADeadline <= NOW()`
    );
    console.log(`Already past their deadline, no alerts will be sent: ${result[0].affectedRows}`);
  }

  if (!(await hasColumn('Attachments', 'UploadedBy'))) {
    await query(
      `ALTER TABLE Attachments
         ADD COLUMN UploadedBy INT NULL,
         ADD COLUMN MimeType VARCHAR(127) NULL,
         ADD COLUMN FileSize INT NULL,
         ADD CONSTRAINT fk_attachments_uploadedby FOREIGN KEY (UploadedBy) REFERENCES Users(UserID)`
    );
  }

  console.log('Migration complete: SLA alerts and ticket attachments ready.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
