/**
 * Forgot-password support. Safe to run more than once.
 * Uses the database configured in backend/.env.
 *
 * Usage (from backend/): node migrations/add-password-resets.js
 */
const { query, closeConnection } = require('../config/database');

async function migrate() {
  // Only the SHA-256 hash of a reset token is stored, never the token itself.
  await query(`
    CREATE TABLE IF NOT EXISTS PasswordResets (
      ResetID INT AUTO_INCREMENT PRIMARY KEY,
      UserID INT NOT NULL,
      TokenHash VARCHAR(64) NOT NULL,
      ExpiresAt DATETIME NOT NULL,
      Used TINYINT(1) NOT NULL DEFAULT 0,
      CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_tokenhash (TokenHash),
      INDEX idx_userid (UserID)
    )
  `);

  // Password reset emails do not belong to a ticket.
  await query('ALTER TABLE EmailNotifications MODIFY TicketID INT NULL');

  // Early versions logged the full reset email, including its secret link.
  await query(
    `UPDATE EmailNotifications
     SET EmailBody = '[Not stored: contains a private link]'
     WHERE TemplateType = 'password_reset'`
  );

  console.log('Migration complete: PasswordResets ready, EmailNotifications.TicketID nullable.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
