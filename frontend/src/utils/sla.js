const HOUR = 36e5;

export const isFinished = (ticket) => ['Resolved', 'Closed'].includes(ticket?.StatusName);

/** Overdue = the deadline has passed and the ticket is not resolved or closed. */
export const isOverdue = (ticket, now = Date.now()) =>
  Boolean(ticket?.SLADeadline) &&
  !isFinished(ticket) &&
  new Date(ticket.SLADeadline).getTime() < now;

/** Resolved or closed, and solved before the deadline. */
export const isSolvedOnTime = (ticket) =>
  isFinished(ticket) && Boolean(ticket.ResolvedAt) &&
  new Date(ticket.ResolvedAt) <= new Date(ticket.SLADeadline);

/** 45m, 5h, 3d: one unit is enough to compare tickets at a glance. */
export const formatDuration = (ms) => {
  const hours = Math.abs(ms) / HOUR;
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}d`;
};

/**
 * Where a ticket stands against its deadline.
 * Returns null when there is nothing to count down to.
 * `used` is the share of the allowed time already spent, 0 to 100.
 */
export const getSla = (ticket, now = Date.now()) => {
  if (!ticket?.SLADeadline || isFinished(ticket)) return null;

  const deadline = new Date(ticket.SLADeadline).getTime();
  const left = deadline - now;
  if (left <= 0) return { tone: 'overdue', text: `${formatDuration(left)} overdue`, used: 100 };

  const total = deadline - new Date(ticket.ReopenedAt || ticket.CreatedAt).getTime();
  const used = total > 0 ? Math.min(100, Math.max(0, 100 - (left / total) * 100)) : 0;
  return {
    tone: used >= 75 ? 'soon' : 'ok',
    text: `${formatDuration(left)} left`,
    used: Math.round(used),
  };
};
