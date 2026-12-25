/**
 * Ticket statuses and priorities: names, IDs and colours.
 * Every page takes its colours from here, so a status looks the same everywhere.
 */

export const STATUS_COLORS = {
  'Open':        { bg: '#E3EDFD', color: '#1D4FB8', dot: '#2F6FE4', statusId: 1 },
  'In Progress': { bg: '#EEE9FC', color: '#5B34B5', dot: '#7C54DE', statusId: 2 },
  'On Hold':     { bg: '#FBF0D9', color: '#7D5206', dot: '#C98A12', statusId: 3 },
  'Resolved':    { bg: '#DDF3E6', color: '#17663D', dot: '#249B5E', statusId: 4 },
  'Reopened':    { bg: '#FBE6F0', color: '#9C2160', dot: '#D23F88', statusId: 6 },
  'Closed':      { bg: '#EBEDF2', color: '#4C5468', dot: '#8A92A6', statusId: 5 },
};

/** `level` is the number of bars shown next to the name. */
export const PRIORITY_COLORS = {
  'Critical': { bg: '#FCE5E3', color: '#B3261E', dot: '#D13B32', level: 4 },
  'High':     { bg: '#FDEBDC', color: '#A8480A', dot: '#E0701F', level: 3 },
  'Medium':   { bg: '#FBF0D9', color: '#7D5206', dot: '#C98A12', level: 2 },
  'Low':      { bg: '#EBEDF2', color: '#4C5468', dot: '#8A92A6', level: 1 },
};

export const getStatusColor = (name) => STATUS_COLORS[name] || STATUS_COLORS['Closed'];
export const getPriorityColor = (name) => PRIORITY_COLORS[name] || PRIORITY_COLORS['Low'];

/**
 * Steps to show for a ticket. On Hold and Reopened are detours, so they only
 * appear while the ticket is in that status.
 */
export const getStatusSteps = (statusName) => {
  if (statusName === 'On Hold') return ['Open', 'In Progress', 'On Hold', 'Resolved', 'Closed'];
  if (statusName === 'Reopened') return ['Open', 'Reopened', 'In Progress', 'Resolved', 'Closed'];
  return ['Open', 'In Progress', 'Resolved', 'Closed'];
};

export const FRIENDLY_STATUS = {
  'Open': 'We received your request',
  'In Progress': 'Our team is working on it',
  'On Hold': 'Waiting for additional information',
  'Resolved': 'Solution has been provided',
  'Reopened': 'Issue reopened, working on it again',
  'Closed': 'Issue completed',
};
