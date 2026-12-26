import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import useAddressFilters from '../../hooks/useAddressFilters';
import useLoad from '../../hooks/useLoad';
import { TicketProblem } from '../../components/ui/TicketPageParts';
import downloadCsv from '../../utils/csv';
import { formatDate } from '../../utils/ticketText';

const MAX_LOGS = 10000;
const PAGE_SIZE = 50;
const DAY = 24 * 60 * 60 * 1000;
const PERIODS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year'], ['dates', 'Choose dates']];

const userOf = (log) => log.UserName || 'System';

/** What changed. Empty when the action already says it, as in "Auto assigned to Rahul". */
const detailsOf = ({ Action, OldValue, NewValue }) => {
  if (OldValue && NewValue) return `${OldValue} → ${NewValue}`;
  const value = NewValue || OldValue || '';
  return Action.includes(value) ? '' : value;
};

const optionsOf = (logs, getValue) => [...new Set(logs.map(getValue).filter(Boolean))].sort();

export default function AdminAuditLogs() {
  const { data, problem, reload } = useLoad([`/admin/audit-logs?limit=${MAX_LOGS}`]);
  const { filters, setFilters, clearFilters, isFiltered } =
    useAddressFilters(['search', 'user', 'role', 'action', 'period', 'from', 'to']);
  const [count, setCount] = useState(PAGE_SIZE);
  const [open, setOpen] = useState(false); // only matters on a phone, where the filters start hidden
  const logs = data?.[0] || [];

  const byDates = filters.period === 'dates';
  // Without a time zone these are read as local time, so a day starts at midnight here
  const from = byDates && filters.from ? new Date(`${filters.from}T00:00:00`) : null;
  const to = byDates && filters.to ? new Date(`${filters.to}T23:59:59.999`) : null;
  const wrongDates = Boolean(from && to && from > to);
  const since = byDates ? from : filters.period && new Date(Date.now() - Number(filters.period) * DAY);

  const search = filters.search.trim().toLowerCase();
  const shown = logs.filter((log) => {
    const created = new Date(log.CreatedAt);
    return `${userOf(log)} ${log.Action} ${detailsOf(log)} ${log.TicketID ? `#${log.TicketID} ${log.TicketTitle || ''}` : ''}`
      .toLowerCase().includes(search)
      && (!filters.user || userOf(log) === filters.user)
      && (!filters.role || log.UserRole === filters.role)
      && (!filters.action || log.Action === filters.action)
      && (!since || created >= since)
      && (!to || created <= to);
  });

  const change = (changes) => { setFilters(changes); setCount(PAGE_SIZE); };
  const select = (key, label, all, choices) => (
    <select className={`ui-input ticket-filter${filters[key] ? ' is-active' : ''}`} aria-label={label}
      value={filters[key]} onChange={(e) => change({ [key]: e.target.value })}>
      <option value="">{all}</option>
      {choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select>
  );
  const names = (values) => values.map((value) => [value, value]);
  const chosen = ['user', 'role', 'action', 'period'].filter((key) => filters[key]).length;

  const handleDownload = () => downloadCsv(
    [
      ['Log ID', 'User', 'Role', 'Action', 'Ticket ID', 'Ticket title', 'Before', 'After', 'Time'],
      ...shown.map((log) => [
        log.LogID, userOf(log), log.UserRole, log.Action, log.TicketID || '', log.TicketTitle,
        log.OldValue, log.NewValue, new Date(log.CreatedAt).toLocaleString('en-IN'),
      ]),
    ],
    `audit-logs-${new Date().toLocaleDateString('en-CA')}.csv` // en-CA writes 2026-01-31
  );

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Audit logs</h1>
          <p className="admin-page-sub">
            {data
              ? `${shown.length} of ${logs.length === MAX_LOGS ? `the newest ${MAX_LOGS}` : logs.length} changes, newest first`
              : 'Who changed what, and when'}
          </p>
        </div>
        <button type="button" className="ui-btn" disabled={shown.length === 0} onClick={handleDownload}>
          Download CSV
        </button>
      </div>

      <div className="ticket-filters" role="search">
        <input type="search" className="ui-input" aria-label="Search logs" placeholder="Search by user, action, ticket or #number"
          value={filters.search} onChange={(e) => change({ search: e.target.value })} />
        <div id="log-filter-row" className={`ticket-filter-row${open ? ' is-open' : ''}`}>
          {select('user', 'User', 'All users', names(optionsOf(logs, userOf)))}
          {select('role', 'Role', 'All roles', names(optionsOf(logs, (log) => log.UserRole)))}
          {select('action', 'Action', 'All actions', names(optionsOf(logs, (log) => log.Action)))}
          {select('period', 'Date', 'Any date', PERIODS)}
        </div>
        {byDates && (
          <div className="log-dates">
            {[['from', 'From'], ['to', 'To']].map(([key, label]) => (
              <label key={key}>
                {label}
                <input type="date" className="ui-input" value={filters[key]} onChange={(e) => change({ [key]: e.target.value })} />
              </label>
            ))}
            {wrongDates && <span className="field-error" role="alert">The first date is after the last date.</span>}
          </div>
        )}
        <div className="ticket-quick-row">
          <button type="button" className="ticket-quick ticket-filter-toggle" aria-expanded={open}
            aria-controls="log-filter-row" onClick={() => setOpen(!open)}>
            {chosen > 0 ? `Filters (${chosen})` : 'Filters'}
          </button>
          {isFiltered && (
            <button type="button" className="row-action" onClick={() => { clearFilters(); setCount(PAGE_SIZE); }}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading audit logs...</div>}
      {data && shown.length === 0 && (
        <div className="ticket-list-message">{isFiltered ? 'No changes match your search' : 'No changes yet'}</div>
      )}

      {shown.length > 0 && (
        <div className="admin-table-container">
          <table className="ticket-table ticket-table-stack list-table log-table">
            <thead>
              <tr><th>What changed</th><th>Ticket</th><th>By</th><th>When</th></tr>
            </thead>
            <tbody>
              {shown.slice(0, count).map((log) => (
                <tr key={log.LogID}>
                  <td className="ticket-cell log-what">
                    {log.Action}
                    {detailsOf(log) && <div className="ticket-meta">{detailsOf(log)}</div>}
                  </td>
                  <td className="log-ticket">
                    {log.TicketTitle && (
                      <Link className="ticket-title" to={`/admin/tickets/${log.TicketID}`}>#{log.TicketID} {log.TicketTitle}</Link>
                    )}
                  </td>
                  <td>
                    {userOf(log)}
                    {log.UserRole && <div className="ticket-meta">{log.UserRole}</div>}
                  </td>
                  <td className="nowrap">{formatDate(log.CreatedAt, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length > count && (
        <div className="ticket-load-more">
          <button type="button" className="ui-btn" onClick={() => setCount(count + PAGE_SIZE)}>Show more</button>
        </div>
      )}
    </div>
  );
}
