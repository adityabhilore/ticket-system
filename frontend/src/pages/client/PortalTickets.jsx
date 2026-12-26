import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useTicketList from '../../hooks/useTicketList';
import TicketFilters, { LoadMoreTickets, TicketListMessage } from '../../components/TicketFilters';
import { FRIENDLY_STATUS } from '../../constants/statusConfig';
import { StatusBadge, PriorityLabel, SlaMeter } from '../../components/ui/TicketLabels';

export default function PortalTickets() {
  const navigate = useNavigate();
  const list = useTicketList('/tickets');
  const { tickets, total } = list;
  const [view, setView] = useState('list');
  const openTicket = (id) => navigate(`/client/tickets/${id}`, { state: list.linkState });

  return (
    <div style={{fontFamily: 'inherit'}}>

      <div className="page-header">
        <div>
          <h1 className="page-title">My Tickets</h1>
          <p className="page-welcome">
            Showing {tickets.length} of {total} tickets
          </p>
        </div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/client/tickets/new')}>
          Raise a ticket
        </button>
      </div>

      <div className="page-content-wrapper">

        <TicketFilters list={list}>
          <div style={{display:'flex',border:'1.5px solid #E2E8F0',
            borderRadius:'8px',overflow:'hidden',flexShrink:0,marginLeft:'auto'}}>
            {[
              {m:'list',svg:<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>},
              {m:'grid',svg:<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>},
            ].map(v=>(
              <button key={v.m} type="button" onClick={()=>setView(v.m)}
                title={v.m==='list'?'List view':'Grid view'}
                aria-pressed={view===v.m}
                style={{padding:'8px 11px',
                  background:view===v.m?'#4F46E5':'transparent',
                  color:view===v.m?'#fff':'#6B7280',border:'none',
                  cursor:'pointer',display:'flex',alignItems:'center',
                  transition:'all 0.15s'}}>
                {v.svg}
              </button>
            ))}
          </div>
        </TicketFilters>
        <TicketListMessage list={list} empty="No tickets yet. Raise your first ticket to get started." />

        <div aria-busy={list.loading} className={list.loading ? 'is-refreshing' : undefined}>
        {/* ──── LIST VIEW ──── */}
        {view==='list'&&!list.failed&&tickets.length>0&&(
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'10px',overflowX:'auto'}}>
            <table className="ticket-table ticket-table-stack">
              <tbody>
                {tickets.map((t) => {
                  const ticketId = t.TicketID;
                  return (
                    <tr key={ticketId} onClick={() => openTicket(ticketId)}>
                      <td className="ticket-id">#{ticketId}</td>
                      <td className="ticket-cell">
                        <button
                          type="button"
                          className="ticket-title"
                          onClick={(e) => { e.stopPropagation(); openTicket(ticketId); }}
                        >
                          {t.Title}
                        </button>
                        <div className="ticket-meta">
                          {FRIENDLY_STATUS[t.StatusName]}, raised{' '}
                          {new Date(t.CreatedAt).toLocaleDateString('en-IN', {
                            day: 'numeric', month: 'short', year: 'numeric' })}
                        </div>
                      </td>
                      <td><PriorityLabel priority={t.PriorityName} /></td>
                      <td><StatusBadge status={t.StatusName} /></td>
                      <td><SlaMeter ticket={t} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ──── GRID VIEW ──── */}
        {view==='grid'&&!list.failed&&tickets.length>0&&(
          <div style={{display:'grid',
            gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',
            gap:'14px'}}>
            {tickets.map(t=>{
              const ticketId = t.TicketID;
              return (
                <div key={ticketId}
                  onClick={() => openTicket(ticketId)}
                  style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: '10px',
                    padding: '16px 18px', cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span className="ticket-id">#{ticketId}</span>
                    <StatusBadge status={t.StatusName} />
                  </div>
                  <button
                    type="button"
                    className="ticket-title"
                    onClick={(e) => { e.stopPropagation(); openTicket(ticketId); }}
                  >
                    {t.Title}
                  </button>
                  <div className="ticket-meta" style={{ marginBottom: '14px' }}>
                    Raised {new Date(t.CreatedAt).toLocaleDateString('en-IN', {
                      day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                    <PriorityLabel priority={t.PriorityName} />
                    <SlaMeter ticket={t} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <LoadMoreTickets list={list} />
        </div>
      </div>
    </div>
  );
}


