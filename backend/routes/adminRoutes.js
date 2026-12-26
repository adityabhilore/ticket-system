const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { buildTicketFilter } = require('../services/ticketFilterService');
const { createNotification } = require('../services/inAppNotificationService');
const { getAdminReport } = require('../services/adminReportService');
const { parseDays } = require('../utils/period');

const {
  getSystemStats,
  getAllUsers,
  getUserById,
  createUserByAdmin,
  updateUserByAdmin,
  deleteUser,
  deleteCompany,
  getEngineers,
} = require('../controllers/adminController');

const {
  getAllCompaniesData,
} = require('../controllers/companyController');

const { verifyToken, authorize } = require('../middleware/authMiddleware');

// All admin routes require authentication and Admin role
router.use(verifyToken, authorize(['Admin']));

/**
 * GET /api/admin/stats
 * Get system overview statistics (Admin only)
 */
router.get('/stats', getSystemStats);

/**
 * GET /api/admin/users
 * Get all users in system (Admin only - no company filter)
 */
router.get('/users', getAllUsers);

/**
 * GET /api/admin/users/engineers
 * Get all engineers with active ticket count (Admin only)
 * NOTE: Must come BEFORE /:userId route to avoid parameterized route matching
 */
router.get('/users/engineers', getEngineers);

/**
 * POST /api/admin/users/create
 * Admin creates new user with any company (Admin only)
 */
router.post('/users', createUserByAdmin);
router.post('/users/create', createUserByAdmin);

/**
 * GET /api/admin/users/:userId
 * Get a specific user by ID (Admin only)
 */
router.get('/users/:userId', getUserById);

/**
 * PUT /api/admin/users/:userId
 * Admin updates a user (Admin only)
 */
router.put('/users/:userId', updateUserByAdmin);

/**
 * DELETE /api/admin/users/:userId
 * Admin deletes a user (Admin only)
 */
router.delete('/users/:userId', deleteUser);

/**
 * GET /api/admin/companies
 * Get all companies in system (Admin only)
 */
router.get('/companies', getAllCompaniesData);

/**
 * DELETE /api/admin/companies/:companyId
 * Admin deletes a company (Admin only)
 */
router.delete('/companies/:companyId', deleteCompany);

// ─────────────────────────────────────────────────────────────
// NEW ADMIN ROUTES — Tickets, SLA, Audit Logs, Reports
// ─────────────────────────────────────────────────────────────

/**
 * 2. GET /api/admin/tickets — ALL tickets (admin only)
 */
router.get('/tickets', async (req, res) => {
  try {
    const hasPagination = req.query.page || req.query.limit;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const requestedLimit = parseInt(req.query.limit, 10) || 25;
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const offset = (page - 1) * limit;

    const filter = buildTicketFilter(req.query);

    const countResult = await db.query(`
      SELECT COUNT(*) AS total
      FROM Tickets t
      JOIN Status    s ON t.StatusID   = s.StatusID
      JOIN Priority  p ON t.PriorityID = p.PriorityID
      JOIN Companies c ON t.CompanyID = c.CompanyID
      JOIN Users creator ON t.CreatedBy = creator.UserID
      LEFT JOIN Users assignee ON t.AssignedTo = assignee.UserID
      WHERE IFNULL(t.IsDeleted, 0) = 0
        AND IFNULL(c.IsDeleted, 0) = 0
        AND IFNULL(creator.IsDeleted, 0) = 0
        AND (assignee.UserID IS NULL OR IFNULL(assignee.IsDeleted, 0) = 0)
        ${filter.where}
    `, filter.params);
    const total = countResult[0]?.[0]?.total || 0;

    const limitClause = hasPagination ? 'LIMIT ? OFFSET ?' : '';
    const result = await db.query(`
      SELECT
        t.TicketID,
        t.Title,
        t.IsOverdue,
        t.SLADeadline,
        t.CreatedAt,
        t.UpdatedAt,
        t.ResolvedAt,
        t.ReopenedAt,
        s.StatusID,
        s.Name AS StatusName,
        p.PriorityID,
        p.Name AS PriorityName,
        c.CompanyID,
        c.Name AS CompanyName,
        creator.Name  AS CreatedByName,
        assignee.Name AS AssignedToName,
        assignee.UserID AS AssignedToID
      FROM Tickets t
      JOIN Status    s ON t.StatusID   = s.StatusID
      JOIN Priority  p ON t.PriorityID = p.PriorityID
      JOIN Companies c ON t.CompanyID  = c.CompanyID
      JOIN Users creator  ON t.CreatedBy  = creator.UserID
      LEFT JOIN Users assignee ON t.AssignedTo = assignee.UserID
      WHERE IFNULL(t.IsDeleted, 0) = 0
        AND IFNULL(c.IsDeleted, 0) = 0
        AND IFNULL(creator.IsDeleted, 0) = 0
        AND (assignee.UserID IS NULL OR IFNULL(assignee.IsDeleted, 0) = 0)
        ${filter.where}
      ORDER BY ${filter.orderBy}
      ${limitClause}
    `, hasPagination ? [...filter.params, limit, offset] : filter.params);
    const tickets = result.recordset || result[0] || [];

    if (hasPagination) {
      return res.json({
        success: true,
        data: tickets,
        page,
        limit,
        total,
        hasMore: offset + tickets.length < total,
      });
    }

    res.json({ success: true, data: tickets });
  } catch(err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * 3. PUT /api/admin/tickets/:ticketId/reassign
 */
router.put('/tickets/:ticketId/reassign', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { engineerId } = req.body;
    const { userId } = req;
    
    console.log('▶ REASSIGN START - TicketID:', ticketId, 'EngineerID:', engineerId);

    const engineerResult = await db.query(
      'SELECT UserID, Name FROM Users WHERE UserID = ? AND Role = ? AND IFNULL(IsDeleted, 0) = 0',
      [engineerId, 'Engineer']
    );
    if (!engineerResult || !Array.isArray(engineerResult[0]) || engineerResult[0].length === 0) {
      console.log('❌ Engineer not found:', engineerId);
      return res.status(404).json({ message: 'Engineer not found' });
    }

    const engineer = engineerResult[0][0];
    console.log('✅ Engineer found:', engineer.Name);

    // Get ticket details for notification
    const ticketResult = await db.query(
      'SELECT TicketID, Title FROM Tickets WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0',
      [ticketId]
    );
    const ticket = ticketResult[0][0];
    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }
    console.log('✅ Ticket found:', ticket.Title);

    await db.query(
      'UPDATE Tickets SET AssignedTo = ?, UpdatedAt = NOW() WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0',
      [engineerId, ticketId]
    );
    console.log('✅ Ticket updated to AssignedTo:', engineerId);

    await db.query(
      `INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue)
       VALUES (?, ?, ?, ?)`,
      [ticketId, userId, `Admin reassigned to ${engineer.Name}`, engineer.Name]
    );
    console.log('✅ AuditLog created');

    // Create notification for the engineer
    await createNotification({
      userId: engineerId,
      ticketId,
      type: 'reassigned',
      title: 'Ticket Reassigned',
      message: `You have been assigned to ticket: ${ticket.Title}`,
    });

    res.json({ success: true, message: `Reassigned to ${engineer.Name}` });
  } catch(err) {
    console.error('ERROR in reassign endpoint:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * 4. DELETE /api/admin/tickets/:ticketId
 */
router.delete('/tickets/:ticketId', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const deletedBy = req.userId || null;
    const result = await db.query(
      `UPDATE Tickets
       SET IsDeleted = 1,
           DeletedAt = NOW(),
           DeletedBy = ?
       WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0`,
      [deletedBy, ticketId]
    );

    const affectedRows = result[0]?.affectedRows || result.affectedRows || 0;
    if (affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }

    res.json({ success: true, message: 'Ticket deleted' });
  } catch(err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * 5. GET /api/admin/sla — get all priorities with SLA hours
 */
router.get('/sla', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT PriorityID, Name AS PriorityName, SLAHours FROM Priority ORDER BY PriorityID ASC'
    );
    
    const priorities = result.recordset || result[0] || [];
    
    res.json({ success: true, data: priorities });
  } catch(err) {
    console.error('SLA fetch error:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch SLA settings: ' + err.message });
  }
});

/**
 * 6. PUT /api/admin/sla/:priorityId — update SLA hours
 */
router.put('/sla/:priorityId', async (req, res) => {
  try {
    const { priorityId } = req.params;
    const { slaHours } = req.body;
    const { userId } = req;

    if (!slaHours || slaHours < 1)
      return res.status(400).json({ message: 'SLA hours must be at least 1' });

    const { recordset: [priority] } = await db.query('SELECT Name, SLAHours FROM Priority WHERE PriorityID = ?', [priorityId]);
    if (!priority) return res.status(404).json({ success: false, message: 'Priority not found' });

    await db.query(
      'UPDATE Priority SET SLAHours = ? WHERE PriorityID = ?',
      [slaHours, priorityId]
    );

    // Needs migrations/allow-logs-without-ticket.js. The hours are saved, so a missing log is no failure.
    await db.query(
      `INSERT INTO AuditLogs (TicketID, UserId, Action, OldValue, NewValue)
       VALUES (NULL, ?, 'Updated SLA hours', ?, ?)`,
      [userId, `${priority.Name}: ${priority.SLAHours} hours`, `${priority.Name}: ${slaHours} hours`]
    ).catch((err) => console.error('Could not log the new SLA hours:', err.message));

    res.json({ success: true, message: 'SLA updated successfully' });
  } catch(err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * 7. GET /api/admin/audit-logs — all audit logs
 */
router.get('/audit-logs', async (req, res) => {
  try {
    const { search, userId, limit = 50, offset = 0 } = req.query;

    let where = 'WHERE 1=1';
    let params = [];

    if (userId) {
      where += ' AND al.UserId = ?';
      params.push(userId);
    }
    if (search) {
      where += ' AND (u.Name LIKE ? OR al.Action LIKE ? OR al.TicketID LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const result = await db.query(`
      SELECT
        al.LogID,
        al.TicketID,
        al.Action,
        al.OldValue,
        al.NewValue,
        al.CreatedAt,
        u.Name     AS UserName,
        u.Role     AS UserRole,
        t.Title    AS TicketTitle
      FROM AuditLogs al
      LEFT JOIN Users u   ON al.UserId   = u.UserID
      LEFT JOIN Tickets t ON al.TicketID = t.TicketID
      ${where}
      ORDER BY al.CreatedAt DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), parseInt(offset)]);
    
    const logs = result.recordset || result[0] || [];

    const countResult = await db.query(
      `SELECT COUNT(*) as total FROM AuditLogs al
       LEFT JOIN Users u ON al.UserId = u.UserID ${where}`,
      params
    );
    const countData = countResult.recordset || countResult[0] || [];
    const total = countData[0]?.total || 0;

    res.json({ success: true, data: logs, total });
  } catch(err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * 8. GET /api/admin/reports — figures of all companies
 * Query: days (optional, only tickets raised since then)
 */
router.get('/reports', async (req, res) => {
  const days = parseDays(req.query.days);
  if (days === undefined) {
    return res.status(400).json({ success: false, message: 'Days must be a number from 1 to 9999' });
  }
  try {
    res.json({ success: true, data: await getAdminReport(days) });
  } catch(err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

/**
 * 9. GET /api/users/engineers — for reassign dropdown
 */
router.get('/users/engineers', async (req, res) => {
  try {
    const engineers = await db.query(`
      SELECT u.UserID, u.Name, u.Email,
        (SELECT COUNT(*) FROM Tickets
         WHERE AssignedTo = u.UserID
         AND IFNULL(IsDeleted, 0) = 0
         AND StatusID IN (1, 2)
        ) as activeTickets
      FROM Users u
      WHERE Role = 'Engineer' AND IFNULL(u.IsDeleted, 0) = 0
      ORDER BY activeTickets ASC
    `);
    res.json({ success: true, data: engineers[0] || [] });
  } catch(err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
