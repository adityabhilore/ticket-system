import React, { useEffect, useRef, useState } from 'react';
import { PRIORITY_COLORS } from '../constants/statusConfig';
import api from '../services/api';

const STATUSES = [
  ['active', 'Not finished'],
  ['Open', 'Open'],
  ['In Progress', 'In Progress'],
  ['On Hold', 'On Hold'],
  ['Reopened', 'Reopened'],
  ['finished', 'Resolved or closed'],
];
const PRIORITIES = Object.keys(PRIORITY_COLORS).map((name) => [name, name]);
const PERIODS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']];
const SORTS = [['oldest', 'Oldest first'], ['priority', 'Most urgent first'], ['sla', 'Deadline first']];

/**
 * Search bar and filters for a ticket list. `list` comes from useTicketList.
 * `staff` adds company, engineer and the quick buttons; `ownTickets` hides
 * what makes no sense when every ticket is assigned to the user.
 */
export default function TicketFilters({ list, staff = false, ownTickets = false, children }) {
  const { filters, setFilters, clearFilters, isFiltered } = list;
  const [text, setText] = useState(filters.search);
  const [options, setOptions] = useState({ companies: [], engineers: [] });
  const [open, setOpen] = useState(false); // only matters on a phone, where the filters start hidden
  const chosen = ['status', 'priority', 'company', 'engineer', 'days', 'sort'].filter((key) => filters[key]).length;
  const applied = useRef(filters.search);
  const apply = useRef();
  apply.current = (search) => setFilters({ search });

  // The address changed without typing, for example with the browser's Back button
  useEffect(() => {
    if (filters.search !== applied.current) {
      applied.current = filters.search;
      setText(filters.search);
    }
  }, [filters.search]);

  // Search shortly after the user stops typing
  useEffect(() => {
    const search = text.trim();
    if (search === applied.current) return undefined;
    const timer = setTimeout(() => {
      applied.current = search;
      apply.current(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!staff) return undefined;
    let current = true;
    api.get('/tickets/filter-options')
      .then((res) => { if (current) setOptions(res.data.data); })
      .catch(() => {}); // the other filters still work
    return () => { current = false; };
  }, [staff]);

  const toChoices = (rows) => rows.map(({ id, name }) => [String(id), name]);
  const select = (key, label, all, choices) => (
    <select
      className={`ui-input ticket-filter${filters[key] ? ' is-active' : ''}`}
      aria-label={label}
      value={filters[key]}
      onChange={(e) => setFilters({ [key]: e.target.value })}
    >
      <option value="">{all}</option>
      {/* A value from a link that is not in the list (yet) */}
      {filters[key] && !choices.some(([value]) => value === filters[key]) && (
        <option value={filters[key]}>{filters[key]}</option>
      )}
      {choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  );
  const quick = (key, value, label) => {
    const on = filters[key] === value;
    return (
      <button type="button" className={`ticket-quick${on ? ' is-active' : ''}`} aria-pressed={on}
        onClick={() => setFilters({ [key]: on ? '' : value })}>
        {label}
      </button>
    );
  };

  return (
    <div className="ticket-filters" role="search">
      <input
        type="search"
        className="ui-input ticket-search"
        aria-label="Search tickets"
        placeholder="Search by ticket number or title"
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div id="ticket-filter-row" className={`ticket-filter-row${open ? ' is-open' : ''}`}>
        {select('status', 'Status', 'All statuses', STATUSES)}
        {select('priority', 'Priority', 'All priorities', PRIORITIES)}
        {staff && select('company', 'Company', 'All companies', toChoices(options.companies))}
        {staff && !ownTickets && select('engineer', 'Engineer', 'All engineers',
          [['none', 'Not assigned'], ...toChoices(options.engineers)])}
        {staff && select('days', 'Created', 'Any date', PERIODS)}
        {select('sort', 'Sort by', 'Newest first', SORTS)}
      </div>
      <div className="ticket-quick-row">
        <button type="button" className="ticket-quick ticket-filter-toggle" aria-expanded={open}
          aria-controls="ticket-filter-row" onClick={() => setOpen(!open)}>
          {chosen > 0 ? `Filters (${chosen})` : 'Filters'}
        </button>
        {staff && quick('overdue', '1', 'Overdue')}
        {staff && !ownTickets && quick('engineer', 'none', 'Not assigned')}
        {isFiltered && (
          <button type="button" className="row-action" onClick={() => { setText(''); clearFilters(); }}>
            Clear filters
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

/** What to show instead of a list: loading, an error, or no tickets. Null when there are tickets. */
export function TicketListMessage({ list, empty = 'No tickets yet' }) {
  if (list.failed) {
    return (
      <div className="ticket-list-message" role="alert">
        Could not load the tickets.{' '}
        <button type="button" className="row-action" onClick={list.reload}>Try again</button>
      </div>
    );
  }
  if (list.tickets.length > 0) return null;
  if (list.loading) return <div className="ticket-list-message">Loading tickets...</div>;
  return <div className="ticket-list-message">{list.isFiltered ? 'No tickets match your search' : empty}</div>;
}

export function LoadMoreTickets({ list }) {
  if (!list.hasMore || list.failed) return null;
  return (
    <div className="ticket-load-more">
      <button type="button" className="ui-btn" onClick={list.loadMore} disabled={list.loadingMore || list.loading}>
        {list.loadingMore ? 'Loading...' : 'Load more tickets'}
      </button>
    </div>
  );
}
