const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { verifyToken, authorize } = require('../middleware/authMiddleware');
const { buildTicketFilter } = require('../services/ticketFilterService');
const { getNextEngineer } = require('../services/roundRobinService');
const { createNotification } = require('../services/inAppNotificationService');
const { FINISHED, reopenTicket } = require('../services/ticketReopenService');

// Activity that is only for staff: SLA alerts, and internal notes, whose log
// entry contains the start of the note
const HIDE_STAFF_ACTIVITY = "AND al.Action NOT LIKE 'SLA %' AND al.Action <> 'Added internal note'";

// ============================================================================
// ROUTE 0: GET /api/tickets/activity
// Get recent activity feed for dashboard
// ============================================================================
router.get('/activity', verifyToken, async (req, res) => {
  try {
    const { role, companyId, userId } = req;
    const { limit, all } = req.query;

    let whereClause = '';
    const params = [];

    if (role === 'Client') {
      whereClause = `WHERE t.CompanyID = ? ${HIDE_STAFF_ACTIVITY}`;
      params.push(companyId);
    } else if (role === 'Engineer') {
      whereClause = 'WHERE (t.AssignedTo = ? OR t.CreatedBy = ?)';
      params.push(userId, userId);
    }

    let limitClause = 'LIMIT 12';
    if (String(all).toLowerCase() === 'true' || String(limit).toLowerCase() === 'all') {
      limitClause = '';
    } else if (limit) {
      const parsedLimit = Number.parseInt(limit, 10);
      if (Number.isFinite(parsedLimit) && parsedLimit > 0) {
        limitClause = `LIMIT ${Math.min(parsedLimit, 500)}`;
      }
    }

    const activityResult = await db.query(
      `SELECT
         al.LogID,
         al.Action,
         al.CreatedAt,
         t.TicketID AS TicketId,
         t.Title AS TicketTitle,
         u.Name AS UserName
       FROM AuditLogs al
       LEFT JOIN Tickets t ON al.TicketID = t.TicketID
       LEFT JOIN Users u ON al.UserId = u.UserID
       ${whereClause}
       ORDER BY al.CreatedAt DESC
       ${limitClause}`,
      params
    );

    res.json({ success: true, data: activityResult[0] || [] });
  } catch (err) {
    console.error('Get ticket activity error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// GET /api/tickets/priorities
// Priorities with the response time (SLA hours) set by the Admin
// ============================================================================
router.get('/priorities', verifyToken, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT PriorityID, Name, SLAHours FROM Priority ORDER BY PriorityID'
    );
    res.json({ success: true, data: result[0] || [] });
  } catch (err) {
    console.error('Get priorities error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// GET /api/tickets/filter-options
// Companies and engineers to choose from when filtering a staff ticket list:
// only those with a ticket this user can see
// ============================================================================
router.get('/filter-options', verifyToken, authorize(['Admin', 'Manager', 'Engineer']), async (req, res) => {
  try {
    const own = req.role === 'Engineer' ? 'AND t.AssignedTo = ?' : '';
    const params = own ? [req.userId] : [];
    const [companies, engineers] = await Promise.all([
      db.query(
        `SELECT DISTINCT c.CompanyID AS id, c.Name AS name
         FROM Tickets t
         JOIN Companies c ON t.CompanyID = c.CompanyID
         WHERE IFNULL(t.IsDeleted, 0) = 0 AND IFNULL(c.IsDeleted, 0) = 0 ${own}
         ORDER BY name, id`,
        params
      ),
      db.query(
        `SELECT DISTINCT u.UserID AS id, u.Name AS name
         FROM Tickets t
         JOIN Users u ON t.AssignedTo = u.UserID
         WHERE IFNULL(t.IsDeleted, 0) = 0 AND IFNULL(u.IsDeleted, 0) = 0 ${own}
         ORDER BY name, id`,
        params
      ),
    ]);
    res.json({ success: true, data: { companies: companies[0], engineers: engineers[0] } });
  } catch (err) {
    console.error('Get filter options error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// ROUTE 1: GET /api/tickets/:ticketId
// Get ticket detail with comments + audit log
// ============================================================================
router.get('/:ticketId', verifyToken, async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { role, companyId, userId } = req;

    // Get ticket with all joined info
    const ticketResult = await db.query(`
      SELECT
        t.TicketID,
        t.Title,
        t.Description,
        t.ProductID,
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
        p.SLAHours,
        c.CompanyID,
        c.Name AS CompanyName,
        creator.Name  AS CreatedByName,
        creator.UserID AS CreatedByID,
        assignee.Name AS AssignedToName,
        assignee.UserID AS AssignedToID,
        pr.ProductName,
        pr.ProductVersion
      FROM Tickets t
      JOIN Status    s ON t.StatusID   = s.StatusID
      JOIN Priority  p ON t.PriorityID = p.PriorityID
      JOIN Companies c ON t.CompanyID  = c.CompanyID
      JOIN Users creator  ON t.CreatedBy  = creator.UserID
      LEFT JOIN Users assignee ON t.AssignedTo = assignee.UserID
      LEFT JOIN Products pr ON t.ProductID = pr.ProductID
      WHERE t.TicketID = ?
        AND IFNULL(t.IsDeleted, 0) = 0
    `, [ticketId]);

    if (!ticketResult || !Array.isArray(ticketResult[0]) || ticketResult[0].length === 0) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }

    const ticket = ticketResult[0][0];

    // Access control: Client only sees their company tickets
    if (role === 'Client' && ticket.CompanyID !== companyId) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Access control: Engineer only sees assigned tickets
    if (role === 'Engineer' && ticket.AssignedToID !== userId) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Get comments from TicketComments table
    // Client sees only public comments (IsInternal = 0)
    let commentSql = `
      SELECT
        tc.CommentID,
        tc.TicketID,
        tc.UserID,
        tc.CommentText AS Content,
        tc.IsInternal,
        tc.CreatedAt,
        u.Name AS UserName,
        u.Role AS UserRole
      FROM TicketComments tc
      JOIN Users u ON tc.UserID = u.UserID
      WHERE tc.TicketID = ?
    `;
    if (role === 'Client') commentSql += ' AND tc.IsInternal = 0';
    commentSql += ' ORDER BY tc.CreatedAt ASC';

    const comments = await db.query(commentSql, [ticketId]);

    // Get audit logs
    const auditLogs = await db.query(`
      SELECT
        al.LogID,
        al.Action,
        al.OldValue,
        al.NewValue,
        al.CreatedAt,
        u.Name AS UserName
      FROM AuditLogs al
      LEFT JOIN Users u ON al.UserId = u.UserID
      WHERE al.TicketID = ?
        ${role === 'Client' ? HIDE_STAFF_ACTIVITY : ''}
      ORDER BY al.CreatedAt DESC
    `, [ticketId]);

    res.json({ success: true, data: { ticket, comments: comments[0] || [], auditLogs: auditLogs[0] || [] } });
  } catch (err) {
    console.error('Get ticket error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// ROUTE 2: POST /api/tickets/:ticketId/comment
// Add comment to ticket
// ============================================================================
router.post('/:ticketId/comment', verifyToken, async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { content, isInternal } = req.body;
    const { role, userId, companyId } = req;

    if (!content?.trim()) {
      return res.status(400).json({ success: false, message: 'Comment is required' });
    }

    // Validate ticket access before inserting comments.
    const ticketAccessResult = await db.query(
      `SELECT TicketID, CompanyID, AssignedTo, CreatedBy
       FROM Tickets
       WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0`,
      [ticketId]
    );

    if (!ticketAccessResult || !Array.isArray(ticketAccessResult[0]) || ticketAccessResult[0].length === 0) {
      return res.status(404).json({ success: false, message: 'Ticket not found' });
    }

    const ticketAccess = ticketAccessResult[0][0];

    if (role === 'Client' && Number(ticketAccess.CompanyID) !== Number(companyId)) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    if (
      role === 'Engineer' &&
      Number(ticketAccess.AssignedTo) !== Number(userId) &&
      Number(ticketAccess.CreatedBy) !== Number(userId)
    ) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Clients cannot post internal notes
    const internal = role === 'Client' ? 0 : (isInternal ? 1 : 0);

    // Insert into TicketComments table
    const result = await db.query(`
      INSERT INTO TicketComments (TicketID, UserID, CommentText, IsInternal, CreatedAt, UpdatedAt)
      VALUES (?, ?, ?, ?, NOW(), NOW())
    `, [ticketId, userId, content.trim(), internal]);

    // Add to AuditLogs
    await db.query(`
      INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue)
      VALUES (?, ?, ?, ?)
    `, [
      ticketId,
      userId,
      internal ? 'Added internal note' : 'Added comment',
      content.trim().substring(0, 100)
    ]);

    // Notify relevant roles who can access this ticket (Assigned Engineer, Managers, Admins)
    const ticketInfoResult = await db.query(
      `SELECT t.TicketID, t.Title, t.CompanyID, t.AssignedTo, u.CompanyID AS AssigneeCompanyID,
              creator.UserID AS CreatorID, creator.Role AS CreatorRole
       FROM Tickets t
       LEFT JOIN Users u ON t.AssignedTo = u.UserID
       LEFT JOIN Users creator ON t.CreatedBy = creator.UserID
       WHERE t.TicketID = ?`,
      [ticketId]
    );
    const ticketInfo = ticketInfoResult[0]?.[0];

    if (ticketInfo) {
      const commenterResult = await db.query(
        'SELECT Name FROM Users WHERE UserID = ?',
        [userId]
      );
      const commenterName = commenterResult[0]?.[0]?.Name || 'Someone';

      const recipientSet = new Set();

      // Use the assigned engineer's company for manager notifications.
      // Fall back to ticket company when ticket is unassigned.
      const companyForNotif = ticketInfo.AssigneeCompanyID || ticketInfo.CompanyID;

      // Notify assigned engineer only (engineers can only open assigned tickets)
      if (ticketInfo.AssignedTo) {
        recipientSet.add(Number(ticketInfo.AssignedTo));
      }

      // Tell the client who raised the ticket, but never about internal notes
      if (!internal && ticketInfo.CreatorRole === 'Client') {
        recipientSet.add(Number(ticketInfo.CreatorID));
      }

      // Notify managers in the relevant internal company
      const managersResult = await db.query(
        `SELECT UserID
         FROM Users
         WHERE CompanyID = ?
           AND Role = 'Manager'`,
        [companyForNotif]
      );
      (managersResult[0] || []).forEach((row) => recipientSet.add(Number(row.UserID)));

      const adminsResult = await db.query(
        'SELECT UserID FROM Users WHERE Role = ?',
        ['Admin']
      );
      (adminsResult[0] || []).forEach((row) => recipientSet.add(Number(row.UserID)));

      recipientSet.delete(Number(userId));

      const recipientIds = Array.from(recipientSet).filter(Boolean);
      for (const recipientId of recipientIds) {
        await createNotification({
          userId: recipientId,
          ticketId,
          type: 'commented',
          title: internal ? 'New Internal Note' : 'New Comment',
          message: `${commenterName} ${internal ? 'added an internal note' : 'commented'} on ticket: ${ticketInfo.Title}`,
        });
      }
    }

    res.json({ success: true, commentId: result[0].insertId || ticketId });
  } catch (err) {
    console.error('Add comment error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// ROUTE 3: PUT /api/tickets/:ticketId/status
// Update ticket status
// ============================================================================
router.put('/:ticketId/status', verifyToken, authorize(['Engineer', 'Manager']), 
  async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { statusId } = req.body;
      const { userId, role } = req;

      if (!statusId) {
        return res.status(400).json({ success: false, message: 'StatusID required' });
      }

      const ticketAccessResult = await db.query(
        `SELECT t.TicketID, t.Title, t.AssignedTo, t.CompanyID, s.Name AS oldStatus,
                creator.UserID AS CreatorID, creator.Role AS CreatorRole
         FROM Tickets t
         JOIN Status s ON t.StatusID = s.StatusID
         LEFT JOIN Users creator ON t.CreatedBy = creator.UserID
         WHERE t.TicketID = ? AND IFNULL(t.IsDeleted, 0) = 0`,
        [ticketId]
      );

      if (!ticketAccessResult || !Array.isArray(ticketAccessResult[0]) || ticketAccessResult[0].length === 0) {
        return res.status(404).json({ success: false, message: 'Ticket not found' });
      }

      const ticketAccess = ticketAccessResult[0][0];

      if (role === 'Engineer' && Number(ticketAccess.AssignedTo) !== Number(userId)) {
        return res.status(403).json({ success: false, message: 'Engineers can update only assigned tickets' });
      }


      // Get new status name
      const newStatusResult = await db.query(
        'SELECT Name FROM Status WHERE StatusID = ?',
        [statusId]
      );

      if (!newStatusResult || !Array.isArray(newStatusResult[0]) || newStatusResult[0].length === 0) {
        return res.status(400).json({ success: false, message: 'Invalid status' });
      }

      const newStatus = newStatusResult[0][0];

      const finishes = FINISHED.includes(newStatus.Name);
      if (FINISHED.includes(ticketAccess.oldStatus) && !finishes) {
        if (!(await reopenTicket(ticketId, { to: newStatus.Name }))) {
          return res.status(409).json({ success: false, message: 'This ticket has changed. Please look at it again.' });
        }
      } else {
        // Closing a Resolved ticket keeps the time it was solved
        await db.query(`
          UPDATE Tickets
          SET StatusID = ?, UpdatedAt = NOW(),
              ResolvedAt = IF(?, COALESCE(ResolvedAt, NOW()), NULL)
          WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0
        `, [statusId, finishes, ticketId]);
      }

      // Add to AuditLogs
      await db.query(`
        INSERT INTO AuditLogs (TicketID, UserId, Action, OldValue, NewValue)
        VALUES (?, ?, ?, ?, ?)
      `, [
        ticketId,
        userId,
        'Status changed',
        ticketAccess.oldStatus || '',
        newStatus.Name
      ]);

      if (ticketAccess.CreatorRole === 'Client' && newStatus.Name !== ticketAccess.oldStatus) {
        await createNotification({
          userId: ticketAccess.CreatorID,
          ticketId,
          type: 'status_changed',
          title: `Ticket ${newStatus.Name}`,
          message: `Your ticket is now ${newStatus.Name}: ${ticketAccess.Title}`,
        });
      }

      // 📧 TRIGGER RESOLVED EMAIL if status = Resolved (4) or Closed (5)
      if ([4, 5].includes(Number(statusId))) {
        const crypto = require('crypto');
        
        // Generate secure reopen token
        const reopenToken = crypto.randomBytes(32).toString('hex');
        const reopenTokenExp = new Date();
        reopenTokenExp.setDate(reopenTokenExp.getDate() + 7); // expires in 7 days
        
        // Save token to ticket
        await db.query(
          'UPDATE Tickets SET ReopenToken=?, ReopenTokenExp=? WHERE TicketID=?',
          [reopenToken, reopenTokenExp, ticketId]
        );

        const { notifyTicketResolved } = require('../services/notificationService');
        notifyTicketResolved(ticketId, reopenToken).catch(err => {
          console.error('⚠️ Resolution email warning (non-blocking):', err.message);
        });
      }

      // 📧 TRIGGER REOPENED EMAIL if status = Reopened (6)
      if (Number(statusId) === 6) {
        const { notifyTicketReopened } = require('../services/notificationService');
        notifyTicketReopened(ticketId).catch(err => {
          console.error('⚠️ Reopened email warning (non-blocking):', err.message);
        });
      }

      res.json({ success: true, message: `Status updated to ${newStatus.Name}` });
    } catch (err) {
      console.error('Update status error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// ============================================================================
// POST /api/tickets/:ticketId/answer
// The client who raised a Resolved ticket says whether it is fixed. Yes closes
// it; no reopens it, with the reason added as a reply
// ============================================================================
router.post('/:ticketId/answer', verifyToken, authorize(['Client']), async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { userId, companyId } = req;
    const { fixed } = req.body;
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';

    if (typeof fixed !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Please say whether the problem is fixed' });
    }
    if (!fixed && !reason) {
      return res.status(400).json({ success: false, message: 'Please tell us what is still wrong' });
    }

    const { recordset: [ticket] } = await db.query(
      `SELECT Title, AssignedTo, CreatedBy FROM Tickets
       WHERE TicketID = ? AND CompanyID = ? AND IFNULL(IsDeleted, 0) = 0`,
      [ticketId, companyId]
    );
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    if (ticket.CreatedBy !== userId) {
      return res.status(403).json({ success: false, message: 'Only the person who raised this ticket can answer' });
    }

    // Only while it is still Resolved, so a double click or an old page changes nothing.
    const newStatus = fixed ? 'Closed' : 'Reopened';
    const closeTicket = async () => {
      const result = await db.query(
        `UPDATE Tickets
         SET StatusID = (SELECT StatusID FROM Status WHERE Name = 'Closed'),
             ReopenToken = NULL, ReopenTokenExp = NULL, UpdatedAt = NOW()
         WHERE TicketID = ? AND StatusID = (SELECT StatusID FROM Status WHERE Name = 'Resolved')`,
        [ticketId]
      );
      return result[0].affectedRows > 0;
    };
    const changed = fixed ? await closeTicket() : await reopenTicket(ticketId, { from: ['Resolved'] });
    if (!changed) {
      return res.status(409).json({ success: false, message: 'This ticket has changed. Please look at it again.' });
    }

    if (!fixed) {
      await db.query(
        `INSERT INTO TicketComments (TicketID, UserID, CommentText, IsInternal, CreatedAt, UpdatedAt)
         VALUES (?, ?, ?, 0, NOW(), NOW())`,
        [ticketId, userId, reason]
      );
    }
    await db.query(
      'INSERT INTO AuditLogs (TicketID, UserId, Action, OldValue, NewValue) VALUES (?, ?, ?, ?, ?)',
      [ticketId, userId, fixed ? 'Client confirmed resolution' : 'Ticket reopened by client', 'Resolved', newStatus]
    );

    const { recordset: managers } = await db.query(
      "SELECT UserID FROM Users WHERE Role = 'Manager' AND IFNULL(IsDeleted, 0) = 0"
    );
    // A reopened ticket needs work again, so managers hear about it too
    const recipients = new Set([ticket.AssignedTo, ...(fixed ? [] : managers.map((user) => user.UserID))]);
    for (const recipientId of recipients) {
      await createNotification({
        userId: recipientId,
        ticketId,
        type: 'status_changed',
        title: fixed ? 'Client Confirmed the Fix' : 'Ticket Reopened by Client',
        message: fixed ? `Ticket closed: ${ticket.Title}` : `${ticket.Title}. Still wrong: ${reason.slice(0, 200)}`,
      });
    }

    if (!fixed) {
      const { notifyTicketReopened } = require('../services/notificationService');
      notifyTicketReopened(ticketId).catch((err) => console.error('Reopened email failed:', err.message));
    }

    res.json({ success: true, data: { status: newStatus } });
  } catch (err) {
    console.error('Answer ticket error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// ROUTE 4: PUT /api/tickets/:ticketId/assign
// Assign ticket to engineer (Admin only)
// ============================================================================
router.put('/:ticketId/assign', verifyToken, authorize(['Admin']), 
  async (req, res) => {
    try {
      const { ticketId } = req.params;
      const { engineerId } = req.body;
      const { userId } = req;

      if (!engineerId) {
        return res.status(400).json({ success: false, message: 'Engineer ID required' });
      }

      // Verify engineer exists
      const engineerResult = await db.query(
        'SELECT UserID, Name FROM Users WHERE UserID = ? AND Role = ? AND IFNULL(IsDeleted, 0) = 0',
        [engineerId, 'Engineer']
      );

      if (!engineerResult || !Array.isArray(engineerResult[0]) || engineerResult[0].length === 0) {
        return res.status(404).json({ success: false, message: 'Engineer not found' });
      }

      const engineer = engineerResult[0][0];

      const { recordset: [ticket] } = await db.query(
        'SELECT Title, AssignedTo FROM Tickets WHERE TicketID = ? AND IFNULL(IsDeleted, 0) = 0',
        [ticketId]
      );
      if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

      // An Open ticket was waiting for an engineer, so work starts now. Any other
      // status stays: a new engineer does not reopen a solved ticket.
      await db.query(`
        UPDATE Tickets t
        JOIN Status s ON s.StatusID = t.StatusID
        SET t.AssignedTo = ?,
            t.StatusID   = IF(s.Name = 'Open', (SELECT StatusID FROM Status WHERE Name = 'In Progress'), t.StatusID),
            t.UpdatedAt  = NOW()
        WHERE t.TicketID = ? AND IFNULL(t.IsDeleted, 0) = 0
      `, [engineerId, ticketId]);

      // Add to AuditLogs
      await db.query(`
        INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue)
        VALUES (?, ?, ?, ?)
      `, [
        ticketId,
        userId,
        `Assigned to ${engineer.Name}`,
        engineer.Name
      ]);

      // Tell the engineer, unless the ticket was already theirs
      if (ticket.AssignedTo !== engineer.UserID) {
        await createNotification({
          userId: engineer.UserID,
          ticketId,
          type: 'assigned',
          title: 'Ticket Assigned',
          message: `You have been assigned to ticket: ${ticket.Title}`,
        });
        const { notifyTicketAssigned } = require('../services/notificationService');
        notifyTicketAssigned(ticketId).catch(err => {
          console.error('⚠️ Assignment email warning (non-blocking):', err.message);
        });
      }

      res.json({ success: true, message: `Ticket assigned to ${engineer.Name}` });
    } catch (err) {
      console.error('Assign ticket error:', err);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
);

// ============================================================================
// ROUTE 5: GET /api/tickets
// Get all tickets (filtered by role)
// ============================================================================
router.get('/', verifyToken, async (req, res) => {
  try {
    const { role, companyId, userId } = req;
    const hasPagination = req.query.page || req.query.limit;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const requestedLimit = parseInt(req.query.limit, 10) || 25;
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE IFNULL(t.IsDeleted, 0) = 0';
    let params = [];

    if (role === 'Client') {
      // Client sees all tickets in their company
      whereClause += ' AND t.CompanyID = ?';
      params = [companyId];
    } else if (role === 'Engineer') {
      // Engineer sees only assigned tickets
      whereClause += ' AND t.AssignedTo = ?';
      params = [userId];
    }
    // Manager sees ALL tickets — no filter

    const filter = buildTicketFilter(req.query);
    whereClause += filter.where;
    params = [...params, ...filter.params];

    const countResult = await db.query(
      `SELECT COUNT(*) AS total
       FROM Tickets t
       JOIN Status   s ON t.StatusID   = s.StatusID
       JOIN Priority p ON t.PriorityID = p.PriorityID
       ${whereClause}`,
      params
    );
    const total = countResult[0]?.[0]?.total || 0;

    const limitClause = hasPagination ? 'LIMIT ? OFFSET ?' : '';
    const queryParams = hasPagination ? [...params, limit, offset] : params;

    const tickets = await db.query(`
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
        c.Name AS CompanyName,
        creator.Name  AS CreatedByName,
        assignee.Name AS AssignedToName
      FROM Tickets t
      JOIN Status    s ON t.StatusID   = s.StatusID
      JOIN Priority  p ON t.PriorityID = p.PriorityID
      JOIN Companies c ON t.CompanyID  = c.CompanyID
      JOIN Users creator  ON t.CreatedBy  = creator.UserID
      LEFT JOIN Users assignee ON t.AssignedTo = assignee.UserID
      ${whereClause}
      ORDER BY ${filter.orderBy}
      ${limitClause}
    `, queryParams);

    const data = tickets[0] || [];
    if (hasPagination) {
      return res.json({
        success: true,
        data,
        page,
        limit,
        total,
        hasMore: offset + data.length < total,
      });
    }

    res.json({ success: true, data });
  } catch (err) {
    console.error('Get tickets error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// ROUTE 7: POST /api/tickets
// Create ticket
// ============================================================================
router.post('/', verifyToken, async (req, res) => {
  try {
    const { title, description, priorityId, productId } = req.body;
    const { userId, companyId, role } = req;

    if (!title?.trim() || !description?.trim() || !priorityId) {
      return res.status(400).json({ success: false, message: 'All fields required' });
    }

    // Get SLAHours for this priority
    const priorityResult = await db.query(
      'SELECT SLAHours FROM Priority WHERE PriorityID = ?',
      [priorityId]
    );

    if (!priorityResult || !Array.isArray(priorityResult[0]) || priorityResult[0].length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid priority' });
    }

    const priority = priorityResult[0][0];

    // Calculate SLA deadline (add SLAHours to now) - convert to MySQL DATETIME format
    const slaDeadline = new Date();
    slaDeadline.setHours(slaDeadline.getHours() + priority.SLAHours);

    // Get Open and In Progress StatusID
    const openStatusResult = await db.query(
      'SELECT StatusID FROM Status WHERE Name = ?',
      ['Open']
    );

    const inProgressStatusResult = await db.query(
      'SELECT StatusID FROM Status WHERE Name = ?',
      ['In Progress']
    );

    if (!openStatusResult || !Array.isArray(openStatusResult[0]) || openStatusResult[0].length === 0) {
      return res.status(400).json({ success: false, message: 'Open status not found in system' });
    }

    if (!inProgressStatusResult || !Array.isArray(inProgressStatusResult[0]) || inProgressStatusResult[0].length === 0) {
      return res.status(400).json({ success: false, message: 'In Progress status not found in system' });
    }

    const openStatus = openStatusResult[0][0];
    const inProgressStatus = inProgressStatusResult[0][0];

    // Verify StatusID is valid
    if (!openStatus || !openStatus.StatusID) {
      return res.status(400).json({ success: false, message: 'Invalid status ID' });
    }

    // 🔄 Use workload-aware round-robin assignment from service
    const selectedEngineer = await getNextEngineer();
    let assignedEngineerId = selectedEngineer?.UserID || null;
    let assignedEngineerName = selectedEngineer?.Name || null;

    // Insert ticket (auto-assign engineer when available)
    // If engineer is assigned, set status to "In Progress", otherwise "Open"
    const ticketStatusId = assignedEngineerId ? inProgressStatus.StatusID : openStatus.StatusID;
    
    const result = await db.query(`
      INSERT INTO Tickets
        (Title, Description, CompanyID, CreatedBy, AssignedTo, PriorityID,
         StatusID, SLADeadline, IsOverdue, ProductID, CreatedAt, UpdatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())
    `, [
      title.trim(),
      description.trim(),
      companyId,
      userId,
      assignedEngineerId,
      priorityId,
      ticketStatusId,
      slaDeadline,
      productId || null
    ]);

    // Add to AuditLogs
    await db.query(`
      INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue)
      VALUES (?, ?, ?, ?)
    `, [result[0].insertId, userId, 'Ticket created', title.trim()]);

    if (assignedEngineerId && assignedEngineerName) {
      await db.query(
        `INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue)
         VALUES (?, ?, ?, ?)`,
        [
          result[0].insertId,
          userId,
          'Ticket Assigned',
          assignedEngineerName,
        ]
      );
    } else {
      await db.query(
        `INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue)
         VALUES (?, ?, ?, ?)`,
        [
          result[0].insertId,
          userId,
          'Manual assignment required',
          'No engineers available - ticket unassigned',
        ]
      );
    }

    // Notify managers and admins when a ticket is created
    const ticketId = result[0].insertId;

    const creatorResult = await db.query(
      'SELECT Name, Role FROM Users WHERE UserID = ?',
      [userId]
    );
    const creatorName = creatorResult[0]?.[0]?.Name || 'User';
    const creatorRole = creatorResult[0]?.[0]?.Role || role || 'User';

    const recipientSet = new Set();

    // All managers
    const managersResult = await db.query(
      `SELECT UserID
       FROM Users
      WHERE LOWER(TRIM(Role)) = 'manager'`
    );
    (managersResult[0] || []).forEach((row) => recipientSet.add(Number(row.UserID)));

    // All admins
    const adminsResult = await db.query(
      `SELECT UserID
       FROM Users
      WHERE LOWER(TRIM(Role)) IN ('admin', 'super admin', 'superadmin')`
    );
    (adminsResult[0] || []).forEach((row) => recipientSet.add(Number(row.UserID)));

    // Safety: do not notify creator
    recipientSet.delete(Number(userId));

    const recipientIds = Array.from(recipientSet).filter(Boolean);
    for (const recipientId of recipientIds) {
      await createNotification({
        userId: recipientId,
        ticketId,
        type: 'created',
        title: 'New Ticket Created',
        message: `${creatorName} (${creatorRole}) created a new ticket: ${title.trim()}`,
      });
    }

    if (assignedEngineerId && assignedEngineerName) {
      await createNotification({
        userId: assignedEngineerId,
        ticketId,
        type: 'assigned',
        title: 'Ticket Assigned',
        message: `New ticket assigned: ${title.trim()}`,
      });
    }

    // TRIGGER EMAIL NOTIFICATIONS (non-blocking)
    console.log(`📧 [TICKET ROUTE] Triggering email notifications for Ticket #${ticketId}...`);
    const { notifyTicketCreated } = require('../services/notificationService');
    notifyTicketCreated(ticketId).then(() => {
      console.log(`✅ [TICKET ROUTE] Email notifications sent for Ticket #${ticketId}`);
    }).catch(err => {
      console.error(`❌ [TICKET ROUTE] Email notification error for Ticket #${ticketId}:`, err.message);
    });

    res.json({
      success: true,
      ticketId: result[0].insertId,
      autoAssignedTo: assignedEngineerId
        ? { userId: assignedEngineerId, name: assignedEngineerName }
        : null,
      message: assignedEngineerId
        ? `Ticket created and assigned to ${assignedEngineerName}`
        : 'Ticket created - awaiting assignment'
    });
  } catch (err) {
    console.error('Create ticket error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// ============================================================================
// ROUTE 8: GET /api/tickets/:ticketId/confirm-resolved
// Handle email button clicks: client confirms resolution or reopens ticket
// No auth required (token-based security)
// ============================================================================
router.get('/:ticketId/confirm-resolved', async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { token, action } = req.query;
    const crypto = require('crypto');

    // Validate params
    if (!token || !action) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`
        <html>
        <head><meta charset="UTF-8"/><title>TicketDesk</title>
        <style>body{font-family:Arial;margin:0;padding:0;background:#F8FAFC}.container{max-width:520px;margin:40px auto;background:#fff;border-radius:16px;box-shadow:0 4px 24px rgba(0,0,0,0.1);overflow:hidden}.header{background:linear-gradient(135deg,#1E1B4B,#4F46E5);padding:28px 40px;text-align:center;color:#fff}.header-title{font-size:24px;font-weight:700;margin:0}.header-subtitle{font-size:13px;color:rgba(255,255,255,0.6);margin-top:3px}.content{padding:32px 40px;text-align:center;background:#FEF2F2;border-bottom:2px solid #FECACA}.content-emoji{font-size:52px;margin-bottom:12px}.content h2{font-size:22px;font-weight:700;color:#991B1B;margin:0 0 10px}.content p{font-size:14px;color:#374151;line-height:1.7;margin:0}.footer{padding:20px 40px;text-align:center}.footer p{font-size:12px;color:#9CA3AF;margin:0}</style></head>
        <body><table width="100%"><tr><td><div class="container"><div class="header"><div class="header-title">TicketDesk</div><div class="header-subtitle">Support System</div></div><div class="content"><div class="content-emoji">❌</div><h2>Invalid Request</h2><p>This link is missing required parameters.</p></div><div class="footer"><p>You can close this window</p></div></div></td></tr></table></body>
        </html>
      `);
    }

    // Get ticket and validate token
    const ticketResult = await db.query(`
      SELECT
        t.TicketID, t.Title, t.ReopenToken, t.ReopenTokenExp,
        t.AssignedTo, t.CreatedBy, t.CompanyID,
        s.Name AS StatusName, s.StatusID
      FROM Tickets t
      JOIN Status s ON t.StatusID = s.StatusID
      WHERE t.TicketID = ? AND IFNULL(t.IsDeleted, 0) = 0
    `, [ticketId]);

    if (!ticketResult[0] || ticketResult[0].length === 0) {
      return buildAndSendResponse(res, 'error', '❌', 'Ticket Not Found', 'This ticket does not exist.');
    }

    const ticket = ticketResult[0][0];

    // Validate token
    if (!ticket.ReopenToken || ticket.ReopenToken !== token) {
      return buildAndSendResponse(res, 'error', '🔒', 'Invalid Link', 'This link is invalid or has been used.');
    }

    // Check expiry
    if (new Date() > new Date(ticket.ReopenTokenExp)) {
      return buildAndSendResponse(res, 'error', '⏰', 'Link Expired', 'This link expired (valid for 7 days). Contact support.');
    }

    // Check ticket is Resolved or Closed
    if (!['Resolved', 'Closed'].includes(ticket.StatusName)) {
      return buildAndSendResponse(res, 'info', 'ℹ️', 'Ticket Already Active', `Ticket #${ticketId} is already being worked on.`);
    }

    // ═══ ACTION: CONFIRMED ═══
    if (action === 'confirmed') {
      // Clear token
      await db.query(
        'UPDATE Tickets SET ReopenToken=NULL, ReopenTokenExp=NULL WHERE TicketID=?',
        [ticketId]
      );

      // Audit log
      await db.query(`
        INSERT INTO AuditLogs (TicketID, UserId, Action, NewValue, CreatedAt)
        VALUES (?, ?, ?, ?, NOW())
      `, [ticketId, ticket.CreatedBy, 'Client confirmed resolution', 'Issue resolved']);

      // Send confirmation email to engineer
      const confirmResult = await db.query(`
        SELECT
          eng.Name AS engineerName,
          eng.Email AS engineerEmail,
          cli.Name AS clientName,
          co.Name AS companyName
        FROM Tickets t
        JOIN Users eng ON t.AssignedTo = eng.UserID
        JOIN Users cli ON t.CreatedBy = cli.UserID
        JOIN Companies co ON t.CompanyID = co.CompanyID
        WHERE t.TicketID = ?
      `, [ticketId]);

      if (confirmResult[0] && confirmResult[0].length > 0) {
        const info = confirmResult[0][0];
        const { sendEmail } = require('../services/emailService');
        
        const engineerHTML = `
          <html><body style="margin:0;padding:0;background:#F8FAFC;font-family:Arial">
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;padding:40px 20px;">
              <tr><td align="center">
                <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,0.08);overflow:hidden;">
                  <tr><td style="background:linear-gradient(135deg,#065F46,#10B981);padding:32px 40px;text-align:center;">
                    <div style="font-size:28px;font-weight:700;color:#fff;">TicketDesk</div>
                    <div style="font-size:13px;color:rgba(255,255,255,0.7);margin-top:4px;">Issue Resolved</div>
                  </td></tr>
                  <tr><td style="background:#F0FDF4;padding:20px 40px;border-bottom:2px solid #BBF7D0;text-align:center;">
                    <div style="font-size:36px;margin-bottom:6px;">✅</div>
                    <div style="font-size:18px;font-weight:700;color:#065F46;">Issue Confirmed Resolved</div>
                  </td></tr>
                  <tr><td style="padding:28px 40px;">
                    <p style="font-size:16px;color:#1E293B;margin:0 0 12px;"><strong>${info.engineerName}</strong>,</p>
                    <p style="font-size:14px;color:#374151;line-height:1.7;margin:0 0 20px;">Great news! The client has confirmed that their issue has been <strong style="color:#10B981;">successfully resolved</strong>. Ticket #${ticketId} is now closed.</p>
                    <table width="100%" cellpadding="0" cellspacing="0" style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:8px;margin-bottom:24px;">
                      <tr><td style="padding:18px 22px;">Ticket: <strong>#${ticketId}</strong> — <strong>${ticket.Title}</strong><br/>Client: <strong>${info.clientName}</strong><br/>Company: <strong>${info.companyName}</strong></td></tr>
                    </table>
                    <p style="font-size:13px;color:#6B7280;">Thank you for resolving this issue!</p>
                  </td></tr>
                  <tr><td style="background:#F8FAFC;padding:16px 40px;border-top:1px solid #E2E8F0;text-align:center;">
                    <p style="font-size:12px;color:#9CA3AF;margin:0;">TicketDesk Support System</p>
                  </td></tr>
                </table>
              </td></tr>
            </table>
          </body></html>
        `;

        sendEmail(
          info.engineerEmail,
          `✅ Ticket Confirmed Resolved #${ticketId} — ${ticket.Title}`,
          engineerHTML,
          'TICKET_CONFIRMED',
          ticketId,
          info.engineerName,
          'Engineer'
        ).catch(err => console.error('Confirmation email error:', err));
      }

      return buildAndSendResponse(res, 'success', '🎉', 'Thank You!', `Your issue with ticket #${ticketId} has been marked as resolved. Thanks for your feedback!`);
    }

    // ═══ ACTION: REOPEN ═══
    if (action === 'reopen') {
      if (!(await reopenTicket(ticketId))) {
        return buildAndSendResponse(res, 'info', 'ℹ️', 'Ticket Already Active', `Ticket #${ticketId} is already being worked on.`);
      }

      // Audit log
      await db.query(`
        INSERT INTO AuditLogs (TicketID, UserId, Action, OldValue, NewValue, CreatedAt)
        VALUES (?, ?, ?, ?, ?, NOW())
      `, [ticketId, ticket.CreatedBy, 'Ticket reopened by client', ticket.StatusName, 'Reopened']);

      // Send reopen email to engineer using notificationService (non-blocking)
      const { notifyTicketReopened } = require('../services/notificationService');
      notifyTicketReopened(ticketId).catch(err => {
        console.error('⚠️ Reopen email warning (non-blocking):', err.message);
      });

      return buildAndSendResponse(res, 'warning', '🔄', 'Ticket Reopened', `Ticket #${ticketId} has been reopened. Our team will work on it again shortly.`);
    }

    return buildAndSendResponse(res, 'error', '❌', 'Invalid Action', 'Unknown action.');

  } catch (err) {
    console.error('Confirm resolved error:', err);
    return buildAndSendResponse(res, 'error', '❌', 'Server Error', 'Something went wrong. Contact support.');
  }
});

// Helper function to send styled response pages
function buildAndSendResponse(res, type, emoji, title, message) {
  const colors = {
    success: { bg: '#F0FDF4', border: '#BBF7D0', title: '#065F46' },
    error: { bg: '#FEF2F2', border: '#FECACA', title: '#991B1B' },
    warning: { bg: '#FFFBEB', border: '#FCD34D', title: '#92400E' },
    info: { bg: '#EFF6FF', border: '#BFDBFE', title: '#1E40AF' },
  };
  const c = colors[type] || colors.info;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8"/>
      <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
      <title>TicketDesk</title>
      <style>
        body { margin:0; padding:0; background:#F8FAFC; font-family:Arial; min-height:100vh; display:flex; align-items:center; justify-content:center; }
        .container { max-width:520px; width:90%; background:#fff; border-radius:16px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.1); }
        .header { background:linear-gradient(135deg,#1E1B4B,#4F46E5); padding:28px 40px; text-align:center; }
        .header-title { font-size:24px; font-weight:700; color:#fff; margin:0; }
        .header-subtitle { font-size:13px; color:rgba(255,255,255,0.6); margin-top:3px; }
        .content { padding:32px 40px; text-align:center; background:${c.bg}; border-bottom:2px solid ${c.border}; }
        .emoji { font-size:52px; margin-bottom:12px; }
        .title { font-size:22px; font-weight:700; color:${c.title}; margin:0 0 10px; }
        .message { font-size:14px; color:#374151; line-height:1.7; margin:0; }
        .footer { padding:20px 40px; text-align:center; }
        .footer p { font-size:12px; color:#9CA3AF; margin:0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <div class="header-title">TicketDesk</div>
          <div class="header-subtitle">Support System</div>
        </div>
        <div class="content">
          <div class="emoji">${emoji}</div>
          <h2 class="title">${title}</h2>
          <p class="message">${message}</p>
        </div>
        <div class="footer">
          <p>You can close this window</p>
        </div>
      </div>
    </body>
    </html>
  `;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
}

// ============================================================================
// ADMIN: POST /api/tickets/:ticketId/test-reopen-email
// Manual trigger for reopened email (for testing/debugging)
// ============================================================================
router.post('/:ticketId/test-reopen-email', verifyToken, authorize(['Admin']), 
  async (req, res) => {
    try {
      const { ticketId } = req.params;
      
      const { notifyTicketReopened } = require('../services/notificationService');
      await notifyTicketReopened(ticketId);
      
      res.json({ success: true, message: `Reopened email triggered for ticket #${ticketId}` });
    } catch (err) {
      console.error('Test reopen email error:', err);
      res.status(500).json({ success: false, message: 'Failed to trigger reopened email', error: err.message });
    }
  }
);

module.exports = router;
