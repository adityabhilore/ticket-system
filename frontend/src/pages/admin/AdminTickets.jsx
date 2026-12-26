import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import useTicketList from '../../hooks/useTicketList';
import TicketFilters, { LoadMoreTickets, TicketListMessage } from '../../components/TicketFilters';
import { confirmAction, notify } from '../../components/ui/Feedback';
import { StatusBadge, PriorityLabel } from '../../components/ui/TicketLabels';
import '../../styles/admin.css';

// Engineer Dropdown Component
const EngineerSelect = ({ value, onChange, engineers, placeholder }) => {
  const [searchText, setSearchText] = useState('');

  const filtered = engineers.filter((eng) =>
    eng.Name.toLowerCase().includes(searchText.toLowerCase())
  );

  return (
    <div style={{ width: '100%' }}>
      <input
        type="text"
        placeholder={placeholder || "Search engineer..."}
        value={searchText}
        onChange={(e) => setSearchText(e.target.value)}
        style={{
          width: '100%',
          padding: '10px 12px',
          border: '1px solid #E5E7EB',
          borderRadius: '8px 8px 0 0',
          fontSize: '14px',
          outline: 'none',
          marginBottom: '8px',
        }}
        autoFocus
      />
      <div
        style={{
          maxHeight: '220px',
          overflowY: 'auto',
          border: '1px solid #E5E7EB',
          borderTop: 'none',
          borderRadius: '0 0 8px 8px',
        }}
      >
        {filtered.length === 0 ? (
          <div style={{ padding: '12px', color: '#9CA3AF', textAlign: 'center', fontSize: '13px' }}>
            No engineers found
          </div>
        ) : (
          filtered.map((eng) => (
            <div
              key={eng.UserID}
              onClick={() => onChange(eng.UserID)}
              style={{
                padding: '12px',
                cursor: 'pointer',
                backgroundColor: value === eng.UserID ? '#F3F4F6' : '#fff',
                borderLeft: value === eng.UserID ? '4px solid #4338CA' : '4px solid transparent',
                color: value === eng.UserID ? '#1F2937' : '#6B7280',
                fontWeight: value === eng.UserID ? '600' : '400',
                fontSize: '14px',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => {
                e.target.style.backgroundColor = '#F9FAFB';
              }}
              onMouseLeave={(e) => {
                e.target.style.backgroundColor = value === eng.UserID ? '#F3F4F6' : '#fff';
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: '500' }}>{eng.Name}</span>
                <span style={{ fontSize: '12px', opacity: 0.7 }}>({eng.activeTickets || 0} active)</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default function AdminTickets() {
  const navigate = useNavigate();
  const list = useTicketList('/admin/tickets');
  const { tickets, total } = list;
  const openTicket = (id) => navigate(`/admin/tickets/${id}`, { state: list.linkState });
  const [deleting, setDeleting] = useState(null);
  const [reassigning, setReassigning] = useState(null);
  const [engineers, setEngineers] = useState([]);
  const [engineersLoading, setEngineersLoading] = useState(false);
  const [selectedEngineer, setSelectedEngineer] = useState('');

  useEffect(() => {
    fetchEngineers();
  }, []);

  const fetchEngineers = async () => {
    try {
      setEngineersLoading(true);
      const res = await api.get('/admin/users/engineers');
      const engineersData = res.data.data || [];
      setEngineers(engineersData);
    } catch (err) {
      console.error('❌ Error fetching engineers:', err);
      console.error('Response status:', err?.response?.status);
      console.error('Response data:', err?.response?.data);
      setEngineers([]);
    } finally {
      setEngineersLoading(false);
    }
  };

  const handleReassign = async (ticketId) => {
    if (!selectedEngineer) {
      notify.error('Please select an engineer');
      return;
    }

    setReassigning(ticketId);
    try {
      await api.put(`/admin/tickets/${ticketId}/reassign`, {
        engineerId: selectedEngineer,
      });
      list.reload();
      setReassigning(null);
      setSelectedEngineer('');
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Failed to reassign ticket');
      setReassigning(null);
    }
  };

  const handleDelete = async (ticketId) => {
    if (!(await confirmAction({
      title: `Delete ticket #${ticketId}?`,
      message: 'It will be removed from every list and report.',
      confirmLabel: 'Delete ticket',
    }))) return;

    setDeleting(ticketId);
    try {
      await api.delete(`/admin/tickets/${ticketId}`);
      list.reload();
    } catch (err) {
      notify.error(err?.response?.data?.message || 'Failed to delete ticket');
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">All Tickets</h1>
          <p className="admin-page-sub">Showing {tickets.length} of {total} tickets</p>
        </div>
      </div>

      <TicketFilters list={list} staff />
      <TicketListMessage list={list} />

      {!list.failed && tickets.length > 0 && (
      <div aria-busy={list.loading} className={list.loading ? 'is-refreshing' : undefined}>
      <div className="admin-table-container admin-desktop-table">
        <table className="admin-table">
          <thead className="admin-table-header">
            <tr>
              <th>ID</th>
              <th>Title</th>
              <th>Company</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Created</th>
              <th>Assigned To</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody className="admin-table-body">
            {tickets.map((ticket) => (
                <tr key={ticket.TicketID}>
                  <td className="ticket-id">#{ticket.TicketID}</td>
                  <td>
                    <button
                      type="button"
                      className="ticket-title"
                      onClick={() => openTicket(ticket.TicketID)}
                    >
                      {ticket.Title}
                    </button>
                  </td>
                  <td>{ticket.CompanyName}</td>
                  <td><PriorityLabel priority={ticket.PriorityName} /></td>
                  <td><StatusBadge status={ticket.StatusName} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {new Date(ticket.CreatedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td>{ticket.AssignedToName || <span className="ui-sla-none">Unassigned</span>}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="row-action"
                        onClick={() => {
                          fetchEngineers();
                          setReassigning(ticket.TicketID);
                        }}
                        disabled={reassigning === ticket.TicketID}
                      >
                        Reassign
                      </button>
                      <button
                        type="button"
                        className="row-action row-action-danger"
                        onClick={() => handleDelete(ticket.TicketID)}
                        disabled={deleting === ticket.TicketID}
                      >
                        {deleting === ticket.TicketID ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="admin-mobile-cards">
        {tickets.map((ticket) => (
            <div key={`mobile-${ticket.TicketID}`} className="admin-mobile-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ color: '#9CA3AF', fontWeight: 700, fontSize: 12 }}>#{ticket.TicketID}</span>
                <PriorityLabel priority={ticket.PriorityName} />
              </div>

              <div style={{ fontSize: 14, fontWeight: 700, color: '#1F2937', marginBottom: 8 }}>
                {ticket.Title}
              </div>
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>
                Company: {ticket.CompanyName}
              </div>
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>
                Created: {new Date(ticket.CreatedAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </div>
              <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 8 }}>
                Assigned: {ticket.AssignedToName || '—'}
              </div>

              <div style={{ marginBottom: 12 }}>
                <StatusBadge status={ticket.StatusName} />
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="admin-btn"
                  onClick={() => openTicket(ticket.TicketID)}
                  style={{ padding: '6px 10px', fontSize: '12px' }}
                >
                  View
                </button>
                <button
                  className="admin-btn admin-btn-reassign"
                  onClick={() => {
                    fetchEngineers();
                    setReassigning(ticket.TicketID);
                  }}
                  disabled={reassigning === ticket.TicketID}
                  style={{ padding: '6px 10px', fontSize: '12px' }}
                >
                  {reassigning === ticket.TicketID ? 'Reassigning...' : 'Reassign'}
                </button>
                <button
                  className="admin-btn admin-btn-danger"
                  onClick={() => handleDelete(ticket.TicketID)}
                  disabled={deleting === ticket.TicketID}
                  style={{ padding: '6px 10px', fontSize: '12px' }}
                >
                  {deleting === ticket.TicketID ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
        ))}
      </div>
      <LoadMoreTickets list={list} />
      </div>
      )}

      {/* Reassign Modal */}
      {reassigning && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            animation: 'fadeIn 0.2s ease',
            backdropFilter: 'blur(2px)',
          }}
        >
          <div
            className="admin-card"
            style={{
              maxWidth: '550px',
              width: '90%',
              margin: '0 20px',
              padding: '40px',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.3)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
            }}
          >
            <div style={{ marginBottom: '32px' }}>
              <h2 style={{ fontSize: '28px', fontWeight: '800', marginBottom: '12px', color: '#111827' }}>
                Reassign Ticket
              </h2>
              <p style={{ fontSize: '15px', color: '#6B7280', margin: 0, lineHeight: '1.6' }}>
                Select an engineer from the list below to assign this ticket to them
              </p>
            </div>
            <div className="admin-form-group" style={{ marginBottom: '32px' }}>
              <label className="admin-form-label" style={{ fontSize: '15px', fontWeight: '600', marginBottom: '12px', display: 'block' }}>
                Select Engineer
              </label>
              {engineersLoading ? (
                <div style={{ padding: '40px 12px', background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '8px', color: '#9CA3AF', textAlign: 'center', fontSize: '14px' }}>
                  <div style={{ marginBottom: '12px' }}>Loading engineers...</div>
                  <div style={{ fontSize: '12px', opacity: 0.7 }}>Please wait</div>
                </div>
              ) : engineers.length === 0 ? (
                <div style={{ padding: '40px 12px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '8px', color: '#7F1D1D', textAlign: 'center', fontSize: '14px' }}>
                  <div style={{ marginBottom: '8px', fontWeight: '600' }}>No engineers available</div>
                  <div style={{ fontSize: '12px' }}>Please contact admin to add engineers</div>
                </div>
              ) : (
                <EngineerSelect
                  value={selectedEngineer}
                  onChange={(val) => setSelectedEngineer(val)}
                  engineers={engineers}
                  placeholder="Search engineer by name..."
                />
              )}
              {engineers.length > 0 && selectedEngineer && (
                <div style={{ marginTop: '12px', fontSize: '13px', color: '#6B7280', background: '#F9FAFB', padding: '10px 12px', borderRadius: '6px' }}>
                  <strong>Selected:</strong> {engineers.find(e => e.UserID === selectedEngineer)?.Name} 
                  ({engineers.find(e => e.UserID === selectedEngineer)?.activeTickets || 0} active tickets)
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '32px' }}>
              <button
                className="admin-btn admin-btn-ghost"
                onClick={() => {
                  setReassigning(null);
                  setSelectedEngineer('');
                }}
                style={{ padding: '12px 28px', fontSize: '14px', fontWeight: '600' }}
              >
                Cancel
              </button>
              <button
                className="admin-btn admin-btn-reassign"
                onClick={() => handleReassign(reassigning)}
                style={{ padding: '12px 28px', fontSize: '14px', fontWeight: '600' }}
              >
                Reassign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
