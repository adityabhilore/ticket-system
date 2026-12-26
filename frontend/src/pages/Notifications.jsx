import React from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import useAddressFilters from '../hooks/useAddressFilters';
import { useAuth } from '../hooks/useAuth';
import useFeed from '../hooks/useFeed';
import { notify } from '../components/ui/Feedback';
import SearchInput from '../components/ui/SearchInput';
import { formatDate } from '../utils/ticketText';

const EVENTS = ['notifications:changed'];
const TICKET_PATHS = { Admin: '/admin/tickets', Client: '/client/tickets' };

const TYPES = {
  assigned: { name: 'Assigned', tone: 'blue', staff: true },
  created: { name: 'New ticket', tone: 'indigo', staff: true },
  commented: { name: 'Reply', tone: 'green' },
  status_changed: { name: 'Status', tone: 'violet' },
  attachment: { name: 'File', tone: 'grey' },
  sla: { name: 'Deadline', tone: 'red', staff: true },
  email: { name: 'By email', tone: 'grey' },
};
const TYPE_OF = { reassigned: 'assigned', sla_warning: 'sla', sla_breach: 'sla' };
const typeOf = ({ Type }) => TYPES[TYPE_OF[Type] || Type] || { name: 'Other', tone: 'grey' };

const EMAIL_STATUSES = {
  SENT: { name: 'Sent', tone: 'green' },
  FAILED: { name: 'Not sent', tone: 'red' },
  PENDING: { name: 'Waiting', tone: 'grey' },
};

const isSameDay = (a, b) => a.toDateString() === b.toDateString();

/** Split rows, newest first, into Today, Yesterday and Earlier. */
const groupByDay = (items, dateKey) => {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const groups = { Today: [], Yesterday: [], Earlier: [] };
  items.forEach((item) => {
    const date = new Date(item[dateKey]);
    let day = 'Earlier';
    if (isSameDay(date, today)) day = 'Today';
    else if (isSameDay(date, yesterday)) day = 'Yesterday';
    groups[day].push(item);
  });
  return Object.entries(groups).filter(([, rows]) => rows.length > 0);
};

const formatTime = (value, day) =>
  (day === 'Earlier' ? formatDate(value, true) : new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));

const Tag = ({ name, tone }) => <span className={`feed-tag feed-tag-${tone}`}>{name}</span>;

function Feed({ feed, idKey, dateKey, empty, isFiltered, children }) {
  if (feed.failed) {
    return (
      <div className="ticket-list-message" role="alert">
        Could not load this list.{' '}
        <button type="button" className="row-action" onClick={feed.reload}>Try again</button>
      </div>
    );
  }
  if (!feed.items) return <div className="ticket-list-message">Loading...</div>;
  if (feed.items.length === 0) {
    return <div className="ticket-list-message">{isFiltered ? 'Nothing matches your search' : empty}</div>;
  }
  return (
    <>
      {groupByDay(feed.items, dateKey).map(([day, rows]) => (
        <section key={day} className="feed-day">
          <h2>{day}</h2>
          <ul>{rows.map((row) => <React.Fragment key={row[idKey]}>{children(row, day)}</React.Fragment>)}</ul>
        </section>
      ))}
      {feed.hasMore && (
        <div className="ticket-load-more">
          <button type="button" className="ui-btn" disabled={feed.loadingMore} onClick={feed.loadMore}>
            {feed.loadingMore ? 'Loading...' : 'Show more'}
          </button>
        </div>
      )}
    </>
  );
}

/** The text of a row; a link when it belongs to a ticket. */
function RowBody({ ticketId, ticketPath, onOpen, children }) {
  if (!ticketId) return <div className="feed-body">{children}</div>;
  return <Link className="feed-body" to={`${ticketPath}/${ticketId}`} onClick={onOpen}>{children}</Link>;
}

function FilterSelect({ label, all, value, choices, onChange }) {
  return (
    <select className={`ui-input ticket-filter${value ? ' is-active' : ''}`} aria-label={label}
      value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{all}</option>
      {choices.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  );
}

function TicketNews({ filters, setFilters, isStaff, ticketPath }) {
  const { search, type, read } = filters;
  const feed = useFeed('/auth/notifications', 'NotificationID', { search, type, read }, EVENTS);

  const markRead = async (path) => {
    try {
      await api.put(path);
      await feed.reload();
    } catch (err) {
      notify.error('Could not mark this as read. Please try again.');
    }
  };

  return (
    <>
      <div className="ticket-filters" role="search">
        <SearchInput aria-label="Search notifications" placeholder="Search by text or #ticket number"
          value={search} onSearch={(value) => setFilters({ search: value })} />
        <div className="feed-filters">
          <FilterSelect label="Type" all="All types" value={type} onChange={(value) => setFilters({ type: value })}
            choices={Object.entries(TYPES).filter(([, { staff }]) => isStaff || !staff).map(([key, { name }]) => [key, name])} />
          <FilterSelect label="Read or unread" all="Read and unread" value={read} onChange={(value) => setFilters({ read: value })}
            choices={[['unread', 'Only unread'], ['read', 'Only read']]} />
          <button type="button" className="ui-btn" disabled={!feed.unread} onClick={() => markRead('/auth/notifications/read')}>
            {feed.unread ? `Mark all as read (${feed.unread})` : 'Everything is read'}
          </button>
        </div>
      </div>

      <Feed feed={feed} idKey="NotificationID" dateKey="CreatedAt" isFiltered={Boolean(search || type || read)}
        empty="No notifications yet. News about your tickets appears here.">
        {(item, day) => (
          <li className={item.IsRead ? undefined : 'is-unread'}>
            <Tag {...typeOf(item)} />
            <RowBody ticketId={item.TicketID} ticketPath={ticketPath}
              onOpen={() => { if (!item.IsRead) markRead(`/auth/notifications/${item.NotificationID}/read`); }}>
              <span className="feed-title">{item.Title}{!item.IsRead && <span className="sr-only"> (unread)</span>}</span>
              <span className="feed-text">{item.Message}</span>
              <span className="feed-meta">{item.TicketID ? `Ticket #${item.TicketID}, ` : ''}{formatTime(item.CreatedAt, day)}</span>
            </RowBody>
            {!item.IsRead && (
              <button type="button" className="row-action" onClick={() => markRead(`/auth/notifications/${item.NotificationID}/read`)}>
                Mark as read
              </button>
            )}
          </li>
        )}
      </Feed>
    </>
  );
}

function SentEmails({ filters, setFilters, ticketPath }) {
  const { search, status } = filters;
  const feed = useFeed('/auth/emails', 'EmailNotificationID', { search, status }, EVENTS);

  return (
    <>
      <div className="ticket-filters" role="search">
        <SearchInput aria-label="Search emails" placeholder="Search by subject or #ticket number"
          value={search} onSearch={(value) => setFilters({ search: value })} />
        <div className="feed-filters">
          <FilterSelect label="Status" all="Sent or not" value={status} onChange={(value) => setFilters({ status: value })}
            choices={Object.entries(EMAIL_STATUSES).map(([key, { name }]) => [key, name])} />
        </div>
      </div>

      <Feed feed={feed} idKey="EmailNotificationID" dateKey="SentAt" isFiltered={Boolean(search || status)}
        empty="No emails yet. Emails the system sends to you are listed here.">
        {(email, day) => (
          <li>
            <Tag {...(EMAIL_STATUSES[email.Status] || EMAIL_STATUSES.PENDING)} />
            <RowBody ticketId={email.TicketID} ticketPath={ticketPath}>
              <span className="feed-title">{email.Subject}</span>
              {email.TicketTitle && <span className="feed-text">{email.TicketTitle}</span>}
              <span className="feed-meta">{email.TicketID ? `Ticket #${email.TicketID}, ` : ''}{formatTime(email.SentAt, day)}</span>
            </RowBody>
          </li>
        )}
      </Feed>
    </>
  );
}

export default function Notifications() {
  const { user } = useAuth();
  const { filters, setFilters } = useAddressFilters(['tab', 'search', 'type', 'read', 'status']);
  const ticketPath = TICKET_PATHS[user?.role] || '/tickets';
  const onEmails = filters.tab === 'emails';
  const List = onEmails ? SentEmails : TicketNews;

  return (
    <div className="portal-page">
      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">Notifications</h1>
          <p className="portal-page-sub">{onEmails ? 'Emails the system sent to you' : 'What happened on your tickets'}</p>
        </div>
        <div className="ticket-quick-row" role="group" aria-label="What to show">
          {[['', 'Tickets'], ['emails', 'Emails']].map(([tab, name]) => (
            <button key={name} type="button" className={`ticket-quick${filters.tab === tab ? ' is-active' : ''}`}
              aria-pressed={filters.tab === tab}
              onClick={() => setFilters({ tab, search: '', type: '', read: '', status: '' })}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <List key={filters.tab} filters={filters} setFilters={setFilters} isStaff={user?.role !== 'Client'} ticketPath={ticketPath} />
    </div>
  );
}
