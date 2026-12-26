const { query } = require('../config/database');

/**
 * Submit CSAT rating
 */
const submitCSATRating = async (ticketId, userId, rating, comment) => {
  console.log('CSAT: Submitting rating - ticketId:', ticketId, 'userId:', userId, 'rating:', rating);

  // Validate rating is 1-5
  const ratingNum = Number(rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    console.error('Invalid rating:', rating);
    throw new Error('Rating must be an integer between 1 and 5');
  }

  // Validate comment is not empty and at least 10 chars
  if (!comment || comment.trim().length < 10) {
    console.error('Comment too short:', comment?.length);
    throw new Error('Comment must be at least 10 characters');
  }

  // Check if rating already exists for this ticket
  console.log('Checking for existing rating...');
  const existing = await query(
    'SELECT RatingID FROM CSATRatings WHERE TicketID = ? LIMIT 1',
    [ticketId]
  );

  if (existing[0] && existing[0].length > 0) {
    console.log('Rating already exists for ticket:', ticketId);
    throw new Error('This ticket has already been rated');
  }

  // Insert rating
  console.log('Inserting rating into database...');
  const result = await query(
    `INSERT INTO CSATRatings (TicketID, UserID, Stars, Comment, CreatedAt)
     VALUES (?, ?, ?, ?, NOW())`,
    [ticketId, userId, ratingNum, comment.trim()]
  );

  const success = result[0] && result[0].affectedRows > 0;
  console.log('Rating insert result:', success);
  return success;
};

/**
 * Ratings of all companies. With `days`, only ratings given since then count, and
 * the share of rated tickets is that of the tickets finished since then.
 */
const getRatingReport = async (days = null) => {
  const since = (column) => (days ? ` AND ${column} >= DATE_SUB(NOW(), INTERVAL ? DAY)` : '');
  const params = days ? [days] : [];
  const rowsOf = async (sql) => (await query(sql, params)).recordset;
  const counted = `
    FROM CSATRatings cr
    JOIN Tickets t ON t.TicketID = cr.TicketID AND IFNULL(t.IsDeleted, 0) = 0`;

  const [stars, products, [finished], ratings] = await Promise.all([
    rowsOf(`SELECT cr.Stars AS stars, COUNT(*) AS total ${counted}
      WHERE 1 = 1${since('cr.CreatedAt')} GROUP BY cr.Stars`),
    rowsOf(`SELECT p.ProductID AS id, p.ProductName AS name, COUNT(*) AS total,
        AVG(cr.Stars) AS average, COUNT(CASE WHEN cr.Stars <= 3 THEN 1 END) AS low ${counted}
      LEFT JOIN Products p ON p.ProductID = t.ProductID
      WHERE 1 = 1${since('cr.CreatedAt')}
      GROUP BY p.ProductID, p.ProductName ORDER BY average, total DESC`),
    rowsOf(`SELECT COUNT(*) AS total, COUNT(cr.RatingID) AS rated
      FROM Tickets t LEFT JOIN CSATRatings cr ON cr.TicketID = t.TicketID
      WHERE IFNULL(t.IsDeleted, 0) = 0 AND t.StatusID IN (4, 5)${since('t.ResolvedAt')}`),
    rowsOf(`SELECT cr.RatingID, cr.Stars, cr.Comment, cr.CreatedAt, t.TicketID, t.Title,
        c.Name AS CompanyName, u.Name AS UserName, e.Name AS EngineerName ${counted}
      LEFT JOIN Companies c ON c.CompanyID = t.CompanyID
      LEFT JOIN Users u ON u.UserID = cr.UserID
      LEFT JOIN Users e ON e.UserID = t.AssignedTo
      WHERE 1 = 1${since('cr.CreatedAt')}
      ORDER BY cr.CreatedAt DESC, cr.RatingID DESC LIMIT 1000`),
  ]);

  const byStars = [5, 4, 3, 2, 1].map((value) => ({
    stars: value,
    total: stars.find((row) => row.stars === value)?.total || 0,
  }));
  const total = byStars.reduce((sum, row) => sum + row.total, 0);
  const points = byStars.reduce((sum, row) => sum + row.stars * row.total, 0);
  return {
    total,
    average: total > 0 ? points / total : null,
    low: byStars.filter((row) => row.stars <= 3).reduce((sum, row) => sum + row.total, 0),
    finished,
    byStars,
    byProduct: products.map((row) => ({ ...row, average: Number(row.average) })), // MySQL sends averages as text
    ratings,
  };
};

module.exports = { submitCSATRating, getRatingReport };
