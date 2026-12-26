const express = require('express');
const router = express.Router();
const db = require('../config/database');

const {
  login,
  register,
  getCurrentUser,
  forgotPassword,
  resetPassword,
  loginValidationRules,
  registerValidationRules,
  forgotPasswordValidationRules,
  resetPasswordValidationRules,
} = require('../controllers/authController');
const {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  listEmails,
} = require('../controllers/notificationController');

const { verifyToken, authorize, checkNewUserRole } = require('../middleware/authMiddleware');
const { handleValidationErrors } = require('../middleware/validationMiddleware');
const {
  forgotPasswordIpLimiter,
  forgotPasswordEmailLimiter,
  resetPasswordLimiter,
} = require('../middleware/rateLimiters');

/**
 * POST /api/auth/login
 * Login with email and password
 */
router.post(
  '/login',
  loginValidationRules(),
  handleValidationErrors,
  login
);

/**
 * POST /api/auth/register
 * Register new user (Admin and Manager only; only an Admin can create an Admin)
 */
router.post(
  '/register',
  verifyToken,
  authorize(['Admin', 'Manager']),
  checkNewUserRole,
  registerValidationRules(),
  handleValidationErrors,
  register
);

/**
 * POST /api/auth/forgot-password
 * Request a password reset link
 */
router.post(
  '/forgot-password',
  forgotPasswordIpLimiter,
  forgotPasswordValidationRules(),
  handleValidationErrors,
  forgotPasswordEmailLimiter,
  forgotPassword
);

/**
 * POST /api/auth/reset-password
 * Set a new password using a reset token
 */
router.post(
  '/reset-password',
  resetPasswordLimiter,
  resetPasswordValidationRules(),
  handleValidationErrors,
  resetPassword
);

/**
 * GET /api/auth/me
 * Get current user information
 */
router.get('/me', verifyToken, getCurrentUser);

/**
 * GET /api/auth/notifications
 * Notifications of the current user. Query: search, type, read, before, limit
 */
router.get('/notifications', verifyToken, listNotifications);

/**
 * GET /api/auth/notifications/unread
 * Get unread notification count
 */
router.get('/notifications/unread', verifyToken, getUnreadCount);

/**
 * PUT /api/auth/notifications/read
 * Mark all notifications as read
 */
router.put('/notifications/read', verifyToken, markAllAsRead);

/**
 * PUT /api/auth/notifications/:notificationId/read
 * Mark notification as read
 */
router.put('/notifications/:notificationId/read', verifyToken, markAsRead);

/**
 * GET /api/auth/inbound-emails
 * Get all inbound email notifications for current user from Notifications table
 */
router.get('/inbound-emails', verifyToken, async (req, res) => {
  try {
    const { userId, role, companyId } = req;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const requestedLimit = parseInt(req.query.limit, 10) || 25;
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const offset = (page - 1) * limit;

    // Count total email notifications for current user
    const countSql = `
      SELECT COUNT(*) AS total
      FROM Notifications n
      LEFT JOIN InboundEmails ie ON n.InboundEmailID = ie.InboundEmailID
      LEFT JOIN Tickets t ON n.TicketID = t.TicketID
      WHERE n.UserID = ? AND n.Type = 'email'
    `;
    const countResult = await db.query(countSql, [userId]);
    const total = countResult[0]?.[0]?.total || 0;

    // Fetch email notifications
    const sql = `
      SELECT
        CONCAT('email_', n.NotificationID) AS id,
        n.Title AS message,
        n.CreatedAt AS time,
        n.TicketID,
        t.Title AS ticketTitle,
        ie.FromName AS actorName,
        ie.FromEmail AS actorEmail,
        'email' AS type,
        ie.Subject,
        ie.ProcessType,
        n.IsRead
      FROM Notifications n
      LEFT JOIN InboundEmails ie ON n.InboundEmailID = ie.InboundEmailID
      LEFT JOIN Tickets t ON n.TicketID = t.TicketID
      WHERE n.UserID = ? AND n.Type = 'email'
      ORDER BY n.CreatedAt DESC
      LIMIT ? OFFSET ?
    `;

    const result = await db.query(sql, [userId, limit, offset]);
    const data = result[0] || [];

    res.json({
      data,
      page,
      limit,
      total,
      hasMore: offset + data.length < total,
    });
  } catch(err) {
    console.error('Inbound emails error:', err);
    res.status(500).json({ message: 'Failed to fetch inbound emails' });
  }
});

/**
 * GET /api/auth/emails
 * Emails sent to the current user. Query: search, status, before, limit
 */
router.get('/emails', verifyToken, listEmails);

/**
 * POST /api/auth/test-email-trigger (DEVELOPMENT ONLY)
 * Manually trigger email notifications for testing
 * Usage: POST /api/auth/test-email-trigger with { ticketId: 64 }
 */
router.post('/test-email-trigger', verifyToken, async (req, res) => {
  try {
    // Only allow in development
    if (process.env.NODE_ENV !== 'development') {
      return res.status(403).json({
        success: false,
        message: 'Test endpoint not available in production',
      });
    }

    const { ticketId } = req.body;

    if (!ticketId) {
      return res.status(400).json({
        success: false,
        message: 'ticketId is required',
      });
    }

    const { notifyTicketCreated } = require('../services/notificationService');

    console.log(`\n🧪 [TEST] Manually triggering email notifications for ticket #${ticketId}\n`);
    await notifyTicketCreated(ticketId);

    res.json({
      success: true,
      message: `Email notifications triggered for ticket #${ticketId}. Check EmailNotifications table.`,
    });
  } catch (err) {
    console.error('Test email trigger error:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to trigger email notifications',
      error: err.message,
    });
  }
});

module.exports = router;
