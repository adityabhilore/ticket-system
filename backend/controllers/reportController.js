const {
  getTicketStats,
  getSLAComplianceReport,
  getTicketsByPriority,
  getTicketsByStatus,
  getEngineerPerformance,
  getTicketsPerDay,
  getManagerDashboard,
  getTicketTrend,
  getAllTicketsByStatus,
  getAllTicketsByPriority,
  getRecentTickets,
  getEngineerStats,
} = require('../services/reportService');
const { loadReport, createExcel, createPdf } = require('../services/reportExportService');
const { parseDays } = require('../utils/period');

const EXPORT_FORMATS = {
  xlsx: { create: createExcel, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  pdf: { create: createPdf, type: 'application/pdf' },
};

const isTimeZone = (value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return typeof value === 'string';
  } catch (err) {
    return false;
  }
};

/**
 * Download the report as an Excel or PDF file.
 * Query: format (xlsx or pdf), days (optional, all time without it), timeZone (optional).
 */
const exportReport = async (req, res) => {
  const { format, timeZone = 'UTC' } = req.query;
  const days = parseDays(req.query.days);
  const badRequest = (message) => res.status(400).json({ success: false, message });

  if (typeof format !== 'string' || !Object.hasOwn(EXPORT_FORMATS, format)) {
    return badRequest('Format must be xlsx or pdf');
  }
  if (days === undefined) {
    return badRequest('Days must be a number from 1 to 9999');
  }
  if (!isTimeZone(timeZone)) return badRequest('Unknown time zone');

  try {
    const report = await loadReport({
      // Clients only ever get their own company
      companyId: req.role === 'Client' ? req.companyId : null,
      days,
    });
    const { create, type } = EXPORT_FORMATS[format];
    const file = await create(report, timeZone);

    res.attachment(`ticket-report.${format}`);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(file);
  } catch (err) {
    console.error('Export report error:', err);
    return res.status(500).json({ success: false, message: 'Failed to create the report' });
  }
};

/**
 * Get dashboard statistics
 */
const getDashboard = async (req, res) => {
  try {
    const { companyId, role } = req;

    if (role === 'Manager') {
      // Manager dashboard
      const stats = await getManagerDashboard();
      return res.status(200).json({
        success: true,
        data: stats,
      });
    }

    // Client and Engineer dashboard
    const ticketStats = await getTicketStats(companyId);
    const slaReport = await getSLAComplianceReport(companyId);
    const byStatus = await getTicketsByStatus(companyId);
    const byPriority = await getTicketsByPriority(companyId);

    res.status(200).json({
      success: true,
      data: {
        ticketStats,
        slaReport,
        byStatus,
        byPriority,
      },
    });
  } catch (err) {
    console.error('Get dashboard error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
    });
  }
};

/**
 * Get SLA compliance report
 */
const getSLAReport = async (req, res) => {
  try {
    // Managers look after every company
    const report = await getSLAComplianceReport(req.role === 'Manager' ? null : req.companyId);

    res.status(200).json({
      success: true,
      data: report,
    });
  } catch (err) {
    console.error('Get SLA report error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch SLA report',
    });
  }
};

/**
 * Get engineer performance report
 */
const getPerformanceReport = async (req, res) => {
  try {
    const { companyId, role } = req;

    if (role !== 'Manager') {
      return res.status(403).json({
        success: false,
        message: 'Only managers can view performance reports',
      });
    }

    const performance = await getEngineerPerformance(companyId);

    res.status(200).json({
      success: true,
      data: performance,
    });
  } catch (err) {
    console.error('Get performance report error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch performance report',
    });
  }
};

/**
 * Get trending data
 */
const getTrendingData = async (req, res) => {
  try {
    const { companyId } = req;

    const ticketsPerDay = await getTicketsPerDay(companyId);

    res.status(200).json({
      success: true,
      data: ticketsPerDay,
    });
  } catch (err) {
    console.error('Get trending data error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch trending data',
    });
  }
};

/**
 * Get ticket trend for last 7 days
 */
const getTicketTrendData = async (req, res) => {
  try {
    const data = await getTicketTrend();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error('Get ticket trend error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch ticket trend data',
    });
  }
};

/**
 * Get tickets by status
 */
const getTicketsByStatusData = async (req, res) => {
  try {
    const data = await getAllTicketsByStatus();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error('Get by status error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch tickets by status',
    });
  }
};

/**
 * Get tickets by priority
 */
const getTicketsByPriorityData = async (req, res) => {
  try {
    const data = await getAllTicketsByPriority();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error('Get by priority error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch tickets by priority',
    });
  }
};

/**
 * Get recent tickets
 */
const getRecentTicketsData = async (req, res) => {
  try {
    const data = await getRecentTickets();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error('Get recent tickets error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch recent tickets',
    });
  }
};

/**
 * Get engineer stats
 */
const getEngineerStatsData = async (req, res) => {
  try {
    const data = await getEngineerStats();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    console.error('Get engineer stats error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch engineer stats',
    });
  }
};

module.exports = {
  exportReport,
  getDashboard,
  getSLAReport,
  getPerformanceReport,
  getTrendingData,
  getTicketTrendData,
  getTicketsByStatusData,
  getTicketsByPriorityData,
  getRecentTicketsData,
  getEngineerStatsData,
};
