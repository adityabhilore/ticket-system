const express = require('express');
const router = express.Router();
const { verifyToken, authorize } = require('../middleware/authMiddleware');

const {
  submitRating,
  getStats,
  canRate,
} = require('../controllers/csatController');

/**
 * POST /api/csat/submit
 * Submit a CSAT rating for a ticket
 * Body: { ticketId, rating (1-5), comment }
 * Auth: Required (Client)
 */
router.post('/submit', verifyToken, authorize(['Client']), submitRating);

/**
 * GET /api/csat/stats
 * Ratings of all companies
 * Query: days (optional, only ratings given since then)
 * Auth: Required (Manager/Admin only)
 */
router.get('/stats', verifyToken, authorize(['Manager', 'Admin']), getStats);

/**
 * GET /api/csat/can-rate/:ticketId
 * Check if user can rate a specific ticket
 * Auth: Required (Client)
 */
router.get('/can-rate/:ticketId', verifyToken, canRate);

module.exports = router;
