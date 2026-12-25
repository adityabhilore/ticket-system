const { query } = require('../config/database');

/**
 * Pick the engineer for a new ticket: the active engineer with the fewest open
 * tickets, from the whole support team (engineers and clients usually belong to
 * different companies). Ties go to the next engineer in rotation.
 *
 * @returns {object|null} { UserID, Name, Email }, or null if nobody is available
 */
const getNextEngineer = async () => {
  try {
    const engineersResult = await query(
      `SELECT u.UserID, u.Name, u.Email, u.CompanyID, COUNT(s.StatusID) AS OpenTicketCount
       FROM Users u
       JOIN Companies c ON c.CompanyID = u.CompanyID
         AND c.Status = 'Active' AND IFNULL(c.IsDeleted, 0) = 0
       LEFT JOIN Tickets t ON t.AssignedTo = u.UserID AND IFNULL(t.IsDeleted, 0) = 0
       LEFT JOIN Status s ON s.StatusID = t.StatusID AND s.Name NOT IN ('Resolved', 'Closed')
       WHERE u.Role = 'Engineer' AND IFNULL(u.IsDeleted, 0) = 0
       GROUP BY u.UserID, u.Name, u.Email, u.CompanyID
       ORDER BY u.UserID`
    );
    const engineers = engineersResult.recordset;

    if (engineers.length === 0) {
      console.log('❌ [Workload] No active engineers found');
      return null;
    }

    // The last engineer to get a ticket decides who is next in rotation.
    const lastResult = await query(
      `SELECT LastAssignedEngineerID FROM EngineerAssignment
       WHERE LastAssignedEngineerID IS NOT NULL
       ORDER BY LastAssignmentAt DESC
       LIMIT 1`
    );
    const lastEngineerId = lastResult.recordset[0]?.LastAssignedEngineerID ?? 0;
    const rotation = [
      ...engineers.filter((engineer) => engineer.UserID > lastEngineerId),
      ...engineers.filter((engineer) => engineer.UserID <= lastEngineerId),
    ];

    const selected = rotation.reduce((best, engineer) =>
      engineer.OpenTicketCount < best.OpenTicketCount ? engineer : best
    );

    await query(
      `INSERT INTO EngineerAssignment
         (CompanyID, LastAssignedEngineerID, LastAssignmentAt, TotalAssignmentsInRotation)
       VALUES (?, ?, NOW(), 1)
       ON DUPLICATE KEY UPDATE
         LastAssignedEngineerID = VALUES(LastAssignedEngineerID),
         LastAssignmentAt = VALUES(LastAssignmentAt),
         TotalAssignmentsInRotation = TotalAssignmentsInRotation + 1`,
      [selected.CompanyID, selected.UserID]
    );

    console.log(
      `✅ [Workload] Selected ${selected.Name} (ID: ${selected.UserID}) with ${selected.OpenTicketCount} open tickets`
    );
    return { UserID: selected.UserID, Name: selected.Name, Email: selected.Email };
  } catch (error) {
    console.error(`❌ [Workload] Error: ${error.message}`);
    return null;
  }
};

module.exports = { getNextEngineer };
