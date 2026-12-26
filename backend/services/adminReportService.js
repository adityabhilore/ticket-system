const { query } = require('../config/database');

const FINISHED = 't.StatusID IN (4, 5)';
const ON_TIME = `${FINISHED} AND t.ResolvedAt <= t.SLADeadline`;
const OVERDUE = 't.SLADeadline < NOW() AND t.StatusID NOT IN (4, 5)';

const COUNTS = `
  COUNT(t.TicketID) AS total,
  COUNT(CASE WHEN ${FINISHED} THEN 1 END) AS finished,
  COUNT(CASE WHEN ${OVERDUE} THEN 1 END) AS overdue`;

const rowsOf = async (sql, params) => (await query(sql, params)).recordset;

/** Short periods are shown per day, a few months per week, anything longer as 12 months. */
const getSteps = (days) => {
  if (days && days <= 31) return { unit: 'day', size: 1, count: days };
  if (days && days <= 100) return { unit: 'week', size: 7, count: Math.ceil(days / 7) };
  return { unit: 'month', count: 12 };
};

/** First day of the step that lies `ago` steps back, as 2026-01-31. */
const startOfStep = ({ unit, size }, ago) => {
  const now = new Date();
  const start = unit === 'month'
    ? new Date(now.getFullYear(), now.getMonth() - ago, 1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago * size - (size - 1));
  return start.toLocaleDateString('en-CA');
};

/** Tickets raised and tickets finished in each step, each counted on the day it happened. */
const getTrend = async (days) => {
  const steps = getSteps(days);
  const ago = (column) => (steps.unit === 'month'
    ? `PERIOD_DIFF(EXTRACT(YEAR_MONTH FROM CURDATE()), EXTRACT(YEAR_MONTH FROM ${column}))`
    : `FLOOR(DATEDIFF(CURDATE(), ${column}) / ${steps.size})`);

  const [raised, finished] = await Promise.all([
    rowsOf(
      `SELECT ${ago('t.CreatedAt')} AS ago, COUNT(*) AS total
       FROM Tickets t
       WHERE IFNULL(t.IsDeleted, 0) = 0
       GROUP BY ago`
    ),
    rowsOf(
      `SELECT ${ago('t.ResolvedAt')} AS ago, COUNT(*) AS total, COUNT(CASE WHEN ${ON_TIME} THEN 1 END) AS onTime
       FROM Tickets t
       WHERE IFNULL(t.IsDeleted, 0) = 0 AND ${FINISHED} AND t.ResolvedAt IS NOT NULL
       GROUP BY ago`
    ),
  ]);
  const at = (rows, step) => rows.find((row) => Number(row.ago) === step);

  const points = Array.from({ length: steps.count }, (_, index) => {
    const step = steps.count - 1 - index;
    const done = at(finished, step);
    const onTime = done?.onTime || 0;
    return {
      start: startOfStep(steps, step),
      raised: at(raised, step)?.total || 0,
      finished: done?.total || 0,
      onTime,
      late: (done?.total || 0) - onTime,
    };
  });
  return { unit: steps.unit, points };
};

/** Figures of all companies. With `days`, only tickets raised since then count. */
const getAdminReport = async (days = null) => {
  // Part of the JOIN conditions, so names without tickets are still listed
  const counted = `IFNULL(t.IsDeleted, 0) = 0${days ? ' AND t.CreatedAt >= DATE_SUB(NOW(), INTERVAL ? DAY)' : ''}`;
  const params = days ? [days] : [];

  const [[summary], byStatus, byPriority, companies, engineers, trend] = await Promise.all([
    rowsOf(
      `SELECT ${COUNTS},
         COUNT(CASE WHEN ${ON_TIME} THEN 1 END) AS onTime,
         AVG(CASE WHEN ${FINISHED} THEN TIMESTAMPDIFF(MINUTE, t.CreatedAt, t.ResolvedAt) END) / 60 AS averageHours
       FROM Tickets t WHERE ${counted}`,
      params
    ),
    rowsOf(
      `SELECT s.Name AS name, COUNT(t.TicketID) AS total
       FROM Status s LEFT JOIN Tickets t ON t.StatusID = s.StatusID AND ${counted}
       GROUP BY s.StatusID, s.Name ORDER BY s.StatusID`,
      params
    ),
    rowsOf(
      `SELECT p.Name AS name, COUNT(t.TicketID) AS total
       FROM Priority p LEFT JOIN Tickets t ON t.PriorityID = p.PriorityID AND ${counted}
       GROUP BY p.PriorityID, p.Name ORDER BY p.PriorityID`,
      params
    ),
    rowsOf(
      `SELECT c.CompanyID AS id, c.Name AS name, ${COUNTS}
       FROM Companies c LEFT JOIN Tickets t ON t.CompanyID = c.CompanyID AND ${counted}
       WHERE IFNULL(c.IsDeleted, 0) = 0
       GROUP BY c.CompanyID, c.Name ORDER BY total DESC, c.Name`,
      params
    ),
    rowsOf(
      `SELECT u.UserID AS id, u.Name AS name, ${COUNTS}
       FROM Users u LEFT JOIN Tickets t ON t.AssignedTo = u.UserID AND ${counted}
       WHERE u.Role = 'Engineer' AND IFNULL(u.IsDeleted, 0) = 0
       GROUP BY u.UserID, u.Name ORDER BY finished DESC, total DESC, u.Name`,
      params
    ),
    getTrend(days),
  ]);

  return {
    summary: {
      ...summary,
      averageHours: summary.averageHours === null ? null : Math.round(Number(summary.averageHours)),
    },
    byStatus, byPriority, companies, engineers, trend,
  };
};

module.exports = { getAdminReport };
