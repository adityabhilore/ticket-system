import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import ticketService from '../../services/ticketService';
import { showError } from '../../utils/helpers';
import { isOverdue } from '../../utils/sla';
import { StatusBadge, PriorityLabel, SlaMeter } from '../../components/ui/TicketLabels';
import '../../styles/main.css';

const Overdue = () => {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchOverdueTickets();
  }, []);

  const fetchOverdueTickets = async () => {
    try {
      setLoading(true);
      setError('');
      // Get all tickets and filter for overdue ones
      const response = await ticketService.getTickets();
      setTickets(
        (response || [])
          .filter((ticket) => isOverdue(ticket))
          .sort((a, b) => new Date(a.SLADeadline) - new Date(b.SLADeadline))
      );
    } catch (err) {
      setError(showError(err));
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="spinner">Loading overdue tickets...</div>;
  }

  return (
    <div style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Overdue Tickets</h1>
          <p className="page-welcome">Past their deadline and not resolved, longest overdue first</p>
        </div>
      </div>

      <div className="page-content-wrapper">
        {error && (
          <div className="alert alert-danger">
            {error}
          </div>
        )}

      {/* Overdue Tickets Table */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Needs attention</h2>
          <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>
            {tickets.length} ticket{tickets.length !== 1 ? 's' : ''}
          </p>
        </div>

        {tickets.length > 0 ? (
          <div className="table-wrapper">
            <table className="ticket-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Title</th>
                  <th>Company</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Assigned to</th>
                  <th>Overdue by</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => {
                  return (
                    <tr key={ticket.TicketID} onClick={() => navigate(`/tickets/${ticket.TicketID}`)}>
                      <td className="ticket-id">#{ticket.TicketID}</td>
                      <td>
                        <button
                          type="button"
                          className="ticket-title"
                          onClick={(e) => { e.stopPropagation(); navigate(`/tickets/${ticket.TicketID}`); }}
                        >
                          {ticket.Title}
                        </button>
                      </td>
                      <td className="nowrap">{ticket.CompanyName}</td>
                      <td><PriorityLabel priority={ticket.PriorityName} /></td>
                      <td><StatusBadge status={ticket.StatusName} /></td>
                      <td className="nowrap">{ticket.AssignedToName || 'Unassigned'}</td>
                      <td><SlaMeter ticket={ticket} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--text-muted)' }}>
            <p style={{ fontSize: '18px', fontWeight: '600', marginBottom: '8px' }}>No overdue tickets</p>
            <p>All tickets are within their SLA deadlines.</p>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

export default Overdue;
