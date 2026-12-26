import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import useLiveData from '../../hooks/useLiveData';
import api from '../../services/api';
import { confirmAction, notify } from '../../components/ui/Feedback';
import { STATUS_COLORS } from '../../constants/statusConfig';
import { PriorityLabel, SlaMeter, StatusBadge } from '../../components/ui/TicketLabels';
import CSATRating from '../../components/CSATRating';
import TicketAttachments from '../../components/TicketAttachments';
import TicketConversation from '../../components/TicketConversation';
import { checkCanRate } from '../../services/csatService';

const formatDate = (value, withTime) =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime && { hour: '2-digit', minute: '2-digit' }),
  });

/** Lets an Admin choose the engineer for a ticket. */
function AssignEngineer({ ticket, onAssigned }) {
  const [open, setOpen] = useState(false);
  const [engineers, setEngineers] = useState(null);
  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);

  const handleOpen = async () => {
    setOpen(true);
    try {
      setEngineers((await api.get('/admin/users/engineers')).data.data || []);
    } catch (err) {
      setOpen(false);
      notify.error('Could not load the engineers. Please try again.');
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/tickets/${ticket.TicketID}/assign`, { engineerId: Number(selected) });
      setOpen(false);
      setSelected('');
      await onAssigned();
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Failed to assign');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className="row-action" onClick={handleOpen}>
        {ticket.AssignedToID ? 'Change' : 'Assign'}
      </button>
    );
  }
  return (
    <form className="ticket-assign" onSubmit={handleAssign}>
      <select className="ui-input" aria-label="Engineer" value={selected} onChange={(e) => setSelected(e.target.value)}>
        <option value="">{engineers ? 'Choose an engineer' : 'Loading...'}</option>
        {(engineers || []).map((engineer) => (
          <option key={engineer.UserID} value={engineer.UserID}>
            {engineer.Name} ({engineer.activeTickets} active)
          </option>
        ))}
      </select>
      <button type="submit" className="ui-btn ui-btn-primary" disabled={saving || !selected}>
        {saving ? 'Assigning...' : 'Assign'}
      </button>
      <button type="button" className="ui-btn" onClick={() => setOpen(false)}>Cancel</button>
    </form>
  );
}

function TicketPage({ id }) {
  const navigate = useNavigate();
  const listSearch = useLocation().state?.listSearch || '';
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const isStaff = ['Admin', 'Manager', 'Engineer'].includes(user?.role);
  const basePath = isAdmin ? '/admin/tickets' : '/tickets';

  const [ticket, setTicket] = useState(null);
  const [comments, setComments] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [error, setError] = useState('');
  const [canRate, setCanRate] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Only the first load shows a loading page. Later ones update the ticket in
  // place, so the scroll position and a half-written reply are kept.
  const load = useCallback(async () => {
    try {
      const { data } = (await api.get(`/tickets/${id}`)).data;
      setTicket(data.ticket);
      setComments(data.comments);
      setAuditLogs(data.auditLogs);
      setError('');
    } catch (err) {
      const status = err?.response?.status;
      if (status === 403 || status === 404) setError('Ticket not found or access denied');
      else setError((current) => current || 'Could not load this ticket. Please try again.');
    }
  }, [id]);

  useLiveData(load, ['notifications:changed']);

  // Not every change sends a notification, so also catch up on returning to this tab
  useEffect(() => {
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const statusName = ticket?.StatusName;
  useEffect(() => {
    if (isStaff || !statusName) return; // only clients rate tickets
    checkCanRate(id)
      .then((res) => setCanRate(res.data?.data?.canRate === true))
      .catch(() => setCanRate(false));
  }, [id, isStaff, statusName]);

  const handleStatusChange = async (name) => {
    if (name === 'Closed' && !(await confirmAction({
      title: 'Close this ticket?',
      message: 'Nobody can reply to the client on it afterwards, and its status can no longer be changed here.',
      confirmLabel: 'Close ticket',
    }))) return;
    setUpdatingStatus(true);
    try {
      await api.put(`/tickets/${id}/status`, { statusId: STATUS_COLORS[name].statusId });
      await load();
      notify.success(`Status changed to ${name}`);
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Starts an article from the problem and the last public reply by staff.
  const handleWriteArticle = () => {
    const problem = (ticket.Description || '').replace(/^\[Issue Type: .*\]\s*/, '');
    const answer = comments.filter((c) => !c.IsInternal && c.UserRole !== 'Client').pop();
    navigate(isAdmin ? '/admin/help/new' : '/help/new', {
      state: {
        ticketId: ticket.TicketID,
        title: ticket.Title.slice(0, 200),
        body: `Problem\n${problem}\n\nSolution\n${answer?.Content || ''}`,
      },
    });
  };

  const backButton = (
    <button type="button" className="page-back" onClick={() => navigate(`${basePath}${listSearch}`)}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true">
        <polyline points="15 18 9 12 15 6" />
      </svg>
      Back to Tickets
    </button>
  );

  const lostAccess = error.startsWith('Ticket not found');
  if (error && (!ticket || lostAccess)) {
    return (
      <div className="portal-page">
        {backButton}
        <div className="ticket-list-message" role="alert">
          {error}{' '}
          {!lostAccess && <button type="button" className="row-action" onClick={load}>Try again</button>}
        </div>
      </div>
    );
  }
  if (!ticket) return <div className="ticket-list-message">Loading ticket...</div>;

  const isClosed = statusName === 'Closed';
  const isSolved = isClosed || statusName === 'Resolved';
  const canChangeStatus = ['Manager', 'Engineer'].includes(user?.role) && !isClosed;
  // Engineers cannot move a ticket back to Open
  const statuses = Object.keys(STATUS_COLORS)
    .filter((name) => name !== 'Open' || user?.role === 'Manager' || statusName === 'Open');

  const details = [
    ['Company', ticket.CompanyName],
    ['Raised by', ticket.CreatedByName],
    ticket.ProductName && ['Product', [ticket.ProductName, ticket.ProductVersion && `v${ticket.ProductVersion}`].filter(Boolean).join(' ')],
    ['Created', formatDate(ticket.CreatedAt)],
    ['Deadline', ticket.SLADeadline ? formatDate(ticket.SLADeadline, true) : 'Not set'],
  ].filter(Boolean);

  return (
    <div className="portal-page ticket-page">
      {backButton}
      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">{ticket.Title}</h1>
          <p className="portal-page-sub">#{ticket.TicketID} · {ticket.CompanyName}</p>
        </div>
        {isStaff && isSolved && (
          <button type="button" className="ui-btn" onClick={handleWriteArticle}>Write help article</button>
        )}
      </div>

      <div className="split-layout">
        <div className="ticket-main">
          {canRate && (
            <CSATRating
              ticketId={ticket.TicketID}
              onSuccess={() => setCanRate(false)}
              onError={(msg) => console.error('Rating error:', msg)}
            />
          )}
          <TicketConversation
            ticket={ticket}
            comments={comments}
            currentUserId={Number(user?.userId || user?.UserID || user?.id)}
            isStaff={isStaff}
            onSent={load}
          />
        </div>

        <aside className="ticket-side" aria-label="Ticket details">
          <section className="ticket-card ticket-state">
            <div>
              <h2 id="ticket-status-label">Status</h2>
              {canChangeStatus ? (
                <select className="ui-input ticket-status-select" aria-labelledby="ticket-status-label"
                  value={statusName} disabled={updatingStatus}
                  style={{ borderLeftColor: STATUS_COLORS[statusName]?.dot }}
                  onChange={(e) => handleStatusChange(e.target.value)}>
                  {statuses.map((name) => <option key={name}>{name}</option>)}
                </select>
              ) : <StatusBadge status={statusName} />}
            </div>
            <div>
              <h2>Time left</h2>
              <SlaMeter ticket={ticket} wide />
            </div>
            <div>
              <h2>Priority</h2>
              <PriorityLabel priority={ticket.PriorityName} />
            </div>
            <div>
              <h2>Engineer</h2>
              <div className="ticket-engineer">
                {ticket.AssignedToName || <span className="ui-sla-none">Not assigned</span>}
                {isAdmin && <AssignEngineer ticket={ticket} onAssigned={load} />}
              </div>
            </div>
          </section>

          <section className="ticket-card">
            <h2>Details</h2>
            <dl className="ticket-details">
              {details.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            <button type="button" className="row-action ticket-activity-link"
              onClick={() => navigate(`${basePath}/${ticket.TicketID}/activity`)}>
              Activity log ({auditLogs.length})
            </button>
          </section>

          <TicketAttachments
            ticketId={id}
            canAdd={!isClosed}
            note={isStaff ? 'The client can see these files.' : undefined}
          />
        </aside>
      </div>
    </div>
  );
}

/** Starts afresh for another ticket, so a half-written reply never moves to it. */
export default function TicketDetail() {
  const { id } = useParams();
  return <TicketPage key={id} id={id} />;
}
