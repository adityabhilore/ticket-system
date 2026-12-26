/**
 * Knowledge base. Safe to run more than once.
 * Uses the database configured in backend/.env.
 *
 * Usage (from backend/): node migrations/add-articles.js
 */
const { query, closeConnection } = require('../config/database');

async function migrate() {
  await query(`
    CREATE TABLE IF NOT EXISTS Articles (
      ArticleID INT AUTO_INCREMENT PRIMARY KEY,
      Title VARCHAR(200) NOT NULL,
      Body MEDIUMTEXT NOT NULL,
      IsPublished TINYINT(1) NOT NULL DEFAULT 0,
      AuthorID INT NOT NULL,
      SourceTicketID INT NULL,
      CreatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UpdatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FULLTEXT INDEX ft_title (Title),
      FULLTEXT INDEX ft_title_body (Title, Body),
      FOREIGN KEY (AuthorID) REFERENCES Users(UserID),
      FOREIGN KEY (SourceTicketID) REFERENCES Tickets(TicketID) ON DELETE SET NULL
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);
  console.log('Migration complete: knowledge base ready.');
}

migrate()
  .catch((err) => {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  })
  .finally(closeConnection);
