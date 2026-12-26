/**
 * Search, filters and sorting for the ticket lists.
 *
 * The SQL expects these aliases: t (Tickets), s (Status), p (Priority). It only
 * ever narrows a list, so callers keep their own rules about who sees what.
 */
const FINISHED = "('Resolved', 'Closed')";

const STATUS_GROUPS = {
  active: `s.Name NOT IN ${FINISHED}`,
  finished: `s.Name IN ${FINISHED}`,
};

// Each ends with the ID, so tickets never move between pages when dates are equal
const SORTS = {
  newest: 't.CreatedAt DESC, t.TicketID DESC',
  oldest: 't.CreatedAt ASC, t.TicketID ASC',
  priority: 'p.PriorityID ASC, t.CreatedAt DESC, t.TicketID DESC',
  // Finished tickets have no deadline left to meet, so they go last
  sla: `s.Name IN ${FINISHED}, t.SLADeadline IS NULL, t.SLADeadline ASC, t.TicketID ASC`,
};

const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');
const text = (value) => (typeof value === 'string' ? value.trim() : '');
/** An unusable ID becomes 0, which matches nothing rather than everything. */
const toId = (value) => (/^\d{1,9}$/.test(value) ? Number(value) : 0);

/** Returns { where, params, orderBy }. `where` is empty or starts with AND. */
const buildTicketFilter = (query) => {
  const conditions = [];
  const params = [];
  const add = (sql, ...values) => {
    conditions.push(sql);
    params.push(...values);
  };

  const search = text(query.search).slice(0, 200);
  const exactId = search.match(/^#(\d+)$/);
  if (exactId) {
    add('t.TicketID = ?', toId(exactId[1]));
  } else if (search) {
    const words = search.split(/\s+/);
    const title = words.map(() => 't.Title LIKE ?').join(' AND ');
    const titleValues = words.map((word) => `%${escapeLike(word)}%`);
    if (/^\d+$/.test(search)) add(`(${title} OR t.TicketID LIKE ?)`, ...titleValues, `${search}%`);
    else add(`(${title})`, ...titleValues);
  }

  const status = text(query.status);
  if (Object.hasOwn(STATUS_GROUPS, status)) add(STATUS_GROUPS[status]);
  else if (status) add('s.Name = ?', status);

  const priority = text(query.priority);
  if (priority) add('p.Name = ?', priority);

  const company = text(query.company);
  if (company) add('t.CompanyID = ?', toId(company));

  const engineer = text(query.engineer);
  if (engineer === 'none') add('t.AssignedTo IS NULL');
  else if (engineer) add('t.AssignedTo = ?', toId(engineer));

  if (query.overdue === '1') add(`t.SLADeadline < NOW() AND s.Name NOT IN ${FINISHED}`);

  const days = text(query.days);
  if (days) add('t.CreatedAt >= DATE_SUB(NOW(), INTERVAL ? DAY)', Math.min(toId(days), 36500));

  const sort = text(query.sort);
  return {
    where: conditions.map((condition) => ` AND ${condition}`).join(''),
    params,
    orderBy: Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.newest,
  };
};

module.exports = { buildTicketFilter };
