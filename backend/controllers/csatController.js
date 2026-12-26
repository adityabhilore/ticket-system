const { submitCSATRating, getRatingReport } = require('../services/csatService');
const { parseDays } = require('../utils/period');
const { query } = require('../config/database');

/**
 * Submit CSAT rating for a ticket
 * POST /api/csat/submit
 */
const submitRating = async (req, res) => {
  try {
    const { ticketId, rating, comment } = req.body;
    const { userId, companyId, role } = req;

    console.log('🎯 CSAT Submit - ticketId:', ticketId, 'userId:', userId, 'rating:', rating, 'role:', role);

    // Validate input
    if (!ticketId || rating === undefined || !comment) {
      console.log('❌ Missing required fields');
      return res.status(400).json({
        success: false,
        message: 'Ticket ID, rating, and comment are required',
      });
    }

    // Validate rating is 1-5
    if (!Number.isInteger(Number(rating)) || rating < 1 || rating > 5) {
      console.log('❌ Invalid rating:', rating);
      return res.status(400).json({
        success: false,
        message: 'Rating must be a number between 1 and 5',
      });
    }

    // Validate comment length
    if (!comment || comment.trim().length < 10) {
      console.log('❌ Comment too short:', comment?.length);
      return res.status(400).json({
        success: false,
        message: 'Comment must be at least 10 characters',
      });
    }

    // Clients can only rate their own company's tickets
    if (role === 'Client') {
      const ticketCheck = await query(
        'SELECT TicketID, CompanyID, CreatedBy, StatusID FROM Tickets WHERE TicketID = ?',
        [ticketId]
      );

      if (!ticketCheck[0] || !ticketCheck[0][0]) {
        console.log('❌ Ticket not found:', ticketId);
        return res.status(404).json({ success: false, message: 'Ticket not found' });
      }

      const ticket = ticketCheck[0][0];
      console.log('✓ Ticket found:', ticket);

      // Client's company must match and client must have created the ticket
      if (ticket.CompanyID !== companyId) {
        console.log('❌ Company mismatch');
        return res.status(403).json({
          success: false,
          message: 'You can only rate your own tickets',
        });
      }

      if (ticket.CreatedBy !== userId) {
        console.log('❌ User did not create ticket');
        return res.status(403).json({
          success: false,
          message: 'You can only rate tickets you created',
        });
      }

      // Ticket must be Resolved (4) or Closed (5)
      console.log('✓ Checking status:', ticket.StatusID, 'Expected: 4 or 5');
      if (ticket.StatusID !== 4 && ticket.StatusID !== 5) {
        console.log('❌ Ticket status not resolved/closed');
        return res.status(400).json({
          success: false,
          message: 'You can only rate resolved or closed tickets',
        });
      }
    }

    // Submit rating
    console.log('⏳ Submitting rating...');
    await submitCSATRating(ticketId, userId, rating, comment);
    console.log('✅ Rating submitted successfully');

    res.status(201).json({
      success: true,
      message: 'Thank you for your feedback!',
    });
  } catch (err) {
    console.error('❌ Submit CSAT rating error:', err.message);
    console.error('Error details:', err);

    if (err.message.includes('already been rated')) {
      return res.status(400).json({
        success: false,
        message: 'This ticket has already been rated',
      });
    }

    if (err.message.includes('must be at least 10 characters')) {
      return res.status(400).json({
        success: false,
        message: 'Comment must be at least 10 characters',
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to submit rating: ' + err.message,
    });
  }
};

/**
 * Ratings of all companies, for Managers and Admins
 * GET /api/csat/stats?days=30
 */
const getStats = async (req, res) => {
  const days = parseDays(req.query.days);
  if (days === undefined) {
    return res.status(400).json({ success: false, message: 'Days must be a number from 1 to 9999' });
  }
  try {
    res.json({ success: true, data: await getRatingReport(days) });
  } catch (err) {
    console.error('Get CSAT stats error:', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch ratings' });
  }
};

/**
 * Check if ticket can be rated by user
 * GET /api/csat/can-rate/:ticketId
 */
const canRate = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { userId, companyId, role } = req;

    console.log('🎯 canRate check - ticketId:', ticketId, 'userId:', userId, 'role:', role);

    // Only clients can rate
    if (role !== 'Client') {
      console.log('❌ Not a client, role:', role);
      return res.json({ success: true, data: { canRate: false, reason: 'Only clients can rate' } });
    }

    // Get ticket
    const ticketCheck = await query(
      'SELECT TicketID, CompanyID, CreatedBy, StatusID FROM Tickets WHERE TicketID = ?',
      [ticketId]
    );

    if (!ticketCheck[0] || !ticketCheck[0][0]) {
      console.log('❌ Ticket not found:', ticketId);
      return res.json({ success: true, data: { canRate: false, reason: 'Ticket not found' } });
    }

    const ticket = ticketCheck[0][0];
    console.log('✓ Ticket found:', ticket);

    // Check company match
    if (ticket.CompanyID !== companyId) {
      console.log('❌ Company mismatch. Ticket company:', ticket.CompanyID, 'User company:', companyId);
      return res.json({ success: true, data: { canRate: false, reason: 'Not your ticket' } });
    }

    // Check if user created ticket
    if (ticket.CreatedBy !== userId) {
      console.log('❌ User did not create ticket. Ticket creator:', ticket.CreatedBy, 'Current user:', userId);
      return res.json({ success: true, data: { canRate: false, reason: 'Only ticket creator can rate' } });
    }

    // Check if ticket is resolved or closed
    console.log('✓ Ticket status:', ticket.StatusID, '(4=Resolved, 5=Closed)');
    if (ticket.StatusID !== 4 && ticket.StatusID !== 5) {
      console.log('❌ Ticket not resolved or closed');
      return res.json({
        success: true,
        data: { canRate: false, reason: 'Can only rate resolved or closed tickets' },
      });
    }

    // Check if already rated
    const ratingCheck = await query(
      'SELECT RatingID FROM CSATRatings WHERE TicketID = ? LIMIT 1',
      [ticketId]
    );

    if (ratingCheck[0] && ratingCheck[0].length > 0) {
      console.log('⚠️ Already rated');
      return res.json({
        success: true,
        data: { canRate: false, alreadyRated: true, reason: 'Already rated' },
      });
    }

    console.log('✅ User can rate this ticket');
    res.json({
      success: true,
      data: {
        canRate: true,
        reason: 'Ticket can be rated',
      },
    });
  } catch (err) {
    console.error('Can rate check error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to check rating eligibility',
    });
  }
};

module.exports = {
  submitRating,
  getStats,
  canRate,
};
