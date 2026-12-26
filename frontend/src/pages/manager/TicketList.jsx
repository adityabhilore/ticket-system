import React from 'react';
import { useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import useTicketList from '../../hooks/useTicketList';
import TicketFilters, { LoadMoreTickets, TicketListMessage } from '../../components/TicketFilters';
import { StatusBadge, PriorityLabel, SlaMeter } from '../../components/ui/TicketLabels';

export default function TicketList() {
  const { user } = useAuth();
  const navigate  = useNavigate();
  const isManager  = user?.role === 'Manager';
  const list = useTicketList('/tickets');
  const { tickets, total } = list;
  const openTicket = (id) => navigate(`/tickets/${id}`, { state: list.linkState });

  return (
    <div style={{display:'flex',flexDirection:'column',height:'100%',fontFamily: 'inherit'}}>

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isManager ? 'All Tickets' : 'My Assigned Tickets'}
          </h1>
          <p className="page-welcome">
            Showing {tickets.length} of {total} tickets
          </p>
        </div>
      </div>

      <div className="page-content-wrapper" style={{fontFamily: 'inherit'}}>

      <TicketFilters list={list} staff ownTickets={!isManager} />
      <TicketListMessage list={list} />

      {!list.failed && tickets.length > 0 && (
        <div aria-busy={list.loading} className={list.loading ? 'is-refreshing' : undefined}>
        <div className="manager-desktop-table" style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: '10px' }}>
          <table className="ticket-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Title</th>
                <th>Company</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Assigned To</th>
                <th>Time left</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => {
                return (
                  <tr key={t.TicketID} onClick={() => openTicket(t.TicketID)}>
                    <td className="ticket-id">#{t.TicketID}</td>
                    <td>
                      <button
                        type="button"
                        className="ticket-title"
                        onClick={(e) => { e.stopPropagation(); openTicket(t.TicketID); }}
                      >
                        {t.Title}
                      </button>
                      <div className="ticket-meta">
                        {new Date(t.CreatedAt).toLocaleDateString('en-IN', {
                          day: 'numeric', month: 'short', year: 'numeric' })}
                      </div>
                    </td>
                    <td className="nowrap">{t.CompanyName || '–'}</td>
                    <td><PriorityLabel priority={t.PriorityName} /></td>
                    <td><StatusBadge status={t.StatusName} /></td>
                    <td className="nowrap">{t.AssignedToName || <span className="ui-sla-none">Unassigned</span>}</td>
                    <td><SlaMeter ticket={t} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="manager-mobile-cards">
          {tickets.map((t) => {
            return (
              <div
                key={`mobile-ticket-${t.TicketID}`}
                className="manager-mobile-card"
                onClick={()=>openTicket(t.TicketID)}
                style={{ cursor: 'pointer' }}
              >
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
                  <span style={{fontSize:'12px',fontWeight:'700',color:'#4F46E5'}}>#{t.TicketID}</span>
                  <PriorityLabel priority={t.PriorityName} />
                </div>

                <div style={{fontSize:'14px',fontWeight:'700',color:'#1E293B',marginBottom:6}}>{t.Title}</div>
                <div style={{fontSize:'12px',color:'#6B7280',marginBottom:4}}>Company: {t.CompanyName||'—'}</div>
                <div style={{fontSize:'12px',color:'#6B7280',marginBottom:4}}>Assigned: {t.AssignedToName || 'Unassigned'}</div>
                <div style={{fontSize:'12px',color:'#9CA3AF',marginBottom:8}}>
                  {new Date(t.CreatedAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <StatusBadge status={t.StatusName} />
                  <SlaMeter ticket={t} />
                </div>
              </div>
            );
          })}
        </div>

        <LoadMoreTickets list={list} />
        </div>
      )}
      </div>
    </div>
  );
}
