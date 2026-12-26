import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import useTicket from '../../hooks/useTicket';
import { FRIENDLY_STATUS } from '../../constants/statusConfig';
import { getSla } from '../../utils/sla';
import { formatDate, formatProduct, splitIssueType } from '../../utils/ticketText';
import { PriorityLabel, SlaMeter, StatusTracker } from '../../components/ui/TicketLabels';
import { BackButton, TicketDetailsList, TicketProblem } from '../../components/ui/TicketPageParts';
import ConfirmFix from '../../components/ConfirmFix';
import CSATRating from '../../components/CSATRating';
import TicketAttachments from '../../components/TicketAttachments';
import TicketConversation from '../../components/TicketConversation';
import { checkCanRate } from '../../services/csatService';

function TicketPage({ id }) {
  const navigate = useNavigate();
  const { state, pathname } = useLocation();
  const { user } = useAuth();
  const { ticket, comments, problem, load } = useTicket(id);
  const [canRate, setCanRate] = useState(false);

  // Set by the Raise a ticket form. Cleared from the history, so a refresh does not show it again.
  const [raised] = useState(state?.raised);
  useEffect(() => {
    if (state?.raised) navigate(pathname, { replace: true, state: null });
  }, [state, pathname, navigate]);

  const status = ticket?.StatusName;
  useEffect(() => {
    if (!['Resolved', 'Closed'].includes(status)) {
      setCanRate(false);
      return undefined;
    }
    let cancelled = false;
    checkCanRate(id)
      .then((res) => { if (!cancelled) setCanRate(res.data?.data?.canRate === true); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [id, status]);

  const backButton = (
    <BackButton onClick={() => navigate(`/client/tickets${state?.listSearch || ''}`)}>Back to My Tickets</BackButton>
  );
  if (problem) {
    return <div className="portal-page">{backButton}<TicketProblem problem={problem} onRetry={load} /></div>;
  }
  if (!ticket) return <div className="ticket-list-message">Loading ticket...</div>;

  const engineer = ticket.AssignedToName;
  const currentUserId = Number(user?.userId || user?.UserID || user?.id);
  // First ask whether it is fixed. The rating comes after that, once the ticket is closed.
  const askIfFixed = status === 'Resolved' && ticket.CreatedByID === currentUserId;

  return (
    <div className="portal-page ticket-page">
      {backButton}
      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">{ticket.Title}</h1>
          <p className="portal-page-sub">
            Ticket #{ticket.TicketID}, raised on {formatDate(ticket.CreatedAt)}
          </p>
        </div>
      </div>

      {raised && (
        <div className="ui-notice" role="status">
          <strong>Your ticket is raised.</strong>{' '}
          {engineer ? `${engineer} is looking after it.` : 'We will assign an engineer soon.'}{' '}
          You will get a notification when we reply.
        </div>
      )}
      {raised?.filesFailed && (
        <div className="ui-notice is-warning" role="alert">
          Your files could not be uploaded. Please add them again under Attachments.
        </div>
      )}

      <section className="ticket-card ticket-progress" aria-label="Progress">
        <StatusTracker status={status} />
        <p>{FRIENDLY_STATUS[status]}</p>
        {getSla(ticket) && <SlaMeter ticket={ticket} wide />}
      </section>

      <div className="split-layout">
        <div className="ticket-main">
          {askIfFixed && <ConfirmFix ticketId={ticket.TicketID} onAnswered={load} />}
          {canRate && !askIfFixed && <CSATRating ticketId={ticket.TicketID} onSuccess={() => setCanRate(false)} />}
          <TicketConversation
            ticket={ticket}
            comments={comments}
            currentUserId={currentUserId}
            isStaff={false}
            onSent={load}
          />
        </div>

        <aside className="ticket-side" aria-label="Ticket details">
          <section className="ticket-card">
            <h2>Details</h2>
            <TicketDetailsList items={[
              ['Engineer', engineer || 'Not assigned yet'],
              ['Priority', <PriorityLabel priority={ticket.PriorityName} />],
              ['Issue type', splitIssueType(ticket.Description).issueType],
              ['Product', formatProduct(ticket)],
              ['Raised by', ticket.CreatedByName],
              ['Deadline', ticket.SLADeadline && formatDate(ticket.SLADeadline, true)],
            ]} />
          </section>
          <TicketAttachments ticketId={id} canAdd={status !== 'Closed'} />
        </aside>
      </div>
    </div>
  );
}

/** Starts afresh for another ticket, so a half-written reply never moves to it. */
export default function PortalTicketDetail() {
  const { id } = useParams();
  return <TicketPage key={id} id={id} />;
}
