import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import { FRIENDLY_STATUS } from '../../constants/statusConfig';
import { StatusBadge, PriorityLabel, SlaMeter } from '../../components/ui/TicketLabels';

const getTicketId = (ticket) => ticket?.TicketId || ticket?.TicketID || ticket?.ticketId || null;

export default function PortalTickets() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const PAGE_SIZE = 25;
  const [tickets, setTickets]   = useState([]);
  const [allTicketCache, setAllTicketCache] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch]     = useState('');
  const [tab, setTab]           = useState('');
  const [priority, setPriority] = useState('');
  const [sort, setSort]         = useState('newest');
  const [view, setView]         = useState('list');
  const [loading, setLoading]   = useState(true);

  // Handle status filter from URL params
  useEffect(() => {
    const statusParam = searchParams.get('status');
    if (statusParam === 'open') setTab('Open');
    else if (statusParam === 'inProgress') setTab('In Progress');
    else if (statusParam === 'onHold') setTab('On Hold');
    else if (statusParam === 'reopened') setTab('Reopened');
    else if (statusParam === 'resolved') setTab('ResolvedOrClosed');
    else if (statusParam === 'all') setTab('');
  }, [searchParams]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchTickets(1, false); }, []);

  useEffect(() => {
    let r = [...tickets];
    if (search) r = r.filter(t =>
      t.Title?.toLowerCase().includes(search.toLowerCase()) ||
      String(getTicketId(t) || '').includes(search));
    if (tab === 'ResolvedOrClosed') {
      r = r.filter(t => ['Resolved', 'Closed'].includes(t.StatusName));
    } else if (tab === 'Reopened') {
      r = r.filter(t => t.StatusName === 'Reopened');
    } else if (tab) {
      r = r.filter(t => t.StatusName === tab);
    }
    if (priority) r = r.filter(t => t.PriorityName === priority);
    const ord = {Critical:0,High:1,Medium:2,Low:3};
    if (sort==='newest')   r.sort((a,b)=>new Date(b.CreatedAt)-new Date(a.CreatedAt));
    if (sort==='oldest')   r.sort((a,b)=>new Date(a.CreatedAt)-new Date(b.CreatedAt));
    if (sort==='priority') r.sort((a,b)=>(ord[a.PriorityName]||4)-(ord[b.PriorityName]||4));
    if (sort==='sla')      r.sort((a,b)=>{
      const at=a.SLADeadline?new Date(a.SLADeadline):new Date(9e15);
      const bt=b.SLADeadline?new Date(b.SLADeadline):new Date(9e15);
      return at-bt;
    });
    setFiltered(r);
  }, [tickets, search, tab, priority, sort]);

  const visibleFiltered = filtered;

  async function fetchTickets(targetPage = 1, append = false) {
    try {
      if (!append) setLoading(true);
      const res = await api.get('/tickets', {
        params: { page: targetPage, limit: PAGE_SIZE },
      });
      const rawData = res.data?.data || [];
      const allItems = Array.isArray(rawData) ? rawData : [];
      const hasServerPagination =
        typeof res.data?.hasMore === 'boolean' || typeof res.data?.total === 'number';

      if (hasServerPagination) {
        setTickets((prev) => (append ? [...prev, ...allItems] : allItems));
        setHasMore(Boolean(res.data?.hasMore));
        setTotalCount(Number(res.data?.total || allItems.length));
      } else {
        // Fallback for older backend responses that return full dataset.
        if (!append) {
          const firstPage = allItems.slice(0, PAGE_SIZE);
          setAllTicketCache(allItems);
          setTickets(firstPage);
          setHasMore(firstPage.length < allItems.length);
          setTotalCount(allItems.length);
        } else {
          const start = (targetPage - 1) * PAGE_SIZE;
          const nextPage = allTicketCache.slice(start, start + PAGE_SIZE);
          setTickets((prev) => [...prev, ...nextPage]);
          setHasMore(start + nextPage.length < allTicketCache.length);
          setTotalCount(allTicketCache.length);
        }
      }

      setPage(targetPage);
    } catch(e) { console.error(e); setTickets([]); }
    finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  const hasFilter = search||tab||priority||sort!=='newest';

  const clear = () => { setSearch(''); setTab(''); setPriority(''); setSort('newest'); };

  const css = `
    @keyframes spin{to{transform:rotate(360deg)}}
    @keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
    select{-webkit-appearance:none;-moz-appearance:none;appearance:none;}
    input::placeholder{color:#9CA3AF;}
  `;

  if (loading) return (
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',
      minHeight:'400px',flexDirection:'column',gap:'14px',
      fontFamily: 'inherit'}}>
      <style>{css}</style>
      <div style={{width:'32px',height:'32px',border:'3px solid #E2E8F0',
        borderTopColor:'#4F46E5',borderRadius:'50%',
        animation:'spin 0.8s linear infinite'}}/>
      <span style={{color:'#9CA3AF',fontSize:'14px'}}>Loading your tickets...</span>
    </div>
  );

  return (
    <div style={{fontFamily: 'inherit'}}>
      <style>{css}</style>

      <div className="page-header">
        <div>
          <h1 className="page-title">My Tickets</h1>
          <p className="page-welcome">
            Showing {filtered.length} of {totalCount || tickets.length} tickets
          </p>
        </div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/client/tickets/new')}>
          Raise a ticket
        </button>
      </div>

      <div className="page-content-wrapper">

        {/* FILTER BAR */}
        <div style={{background:'#fff',border:'1px solid #E2E8F0',
          borderRadius:'12px',padding:'14px 16px',marginBottom:'12px',
          boxShadow:'0 1px 3px rgba(0,0,0,0.04)'}}>
          <div style={{display:'flex',gap:'10px',alignItems:'center',flexWrap:'wrap'}}>

            {/* Search */}
            <div style={{position:'relative',flex:'1',minWidth:'220px'}}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round"
                style={{position:'absolute',left:'12px',top:'50%',
                  transform:'translateY(-50%)',pointerEvents:'none'}}>
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input type="text"
                placeholder="Search by ticket ID or title..."
                value={search} onChange={e=>setSearch(e.target.value)}
                style={{width:'100%',padding:'9px 36px',border:'1.5px solid #E2E8F0',
                  borderRadius:'8px',fontSize:'13px',fontFamily: 'inherit',
                  outline:'none',boxSizing:'border-box',color:'#1E293B',
                  transition:'border-color 0.15s',background:'#F8FAFC'}}
                onFocus={e=>{e.target.style.borderColor='#4F46E5';e.target.style.background='#fff'}}
                onBlur={e=>{e.target.style.borderColor='#E2E8F0';e.target.style.background='#F8FAFC'}}/>
              {search&&(
                <button onClick={()=>setSearch('')}
                  style={{position:'absolute',right:'10px',top:'50%',
                    transform:'translateY(-50%)',background:'#E5E7EB',border:'none',
                    color:'#6B7280',cursor:'pointer',padding:'0',
                    width:'18px',height:'18px',borderRadius:'50%',
                    fontSize:'12px',display:'flex',alignItems:'center',
                    justifyContent:'center',lineHeight:'1'}}>✕</button>
              )}
            </div>

            {/* Status */}
            <div style={{position:'relative'}}>
              <select value={tab} onChange={e=>setTab(e.target.value)}
                style={{padding:'9px 32px 9px 12px',border:`1.5px solid ${tab?'#4F46E5':'#E2E8F0'}`,
                  borderRadius:'8px',fontSize:'13px',fontFamily: 'inherit',
                  outline:'none',background:'#fff',cursor:'pointer',
                  color:tab?'#1E293B':'#6B7280',fontWeight:tab?'600':'400',
                  minWidth:'170px',transition:'all 0.15s'}}>
                <option value="">All Tickets</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="On Hold">On Hold</option>
                <option value="Reopened">Reopened</option>
                <option value="ResolvedOrClosed">Resolved / Closed</option>
              </select>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round"
                style={{position:'absolute',right:'10px',top:'50%',
                  transform:'translateY(-50%)',pointerEvents:'none'}}>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>

            {/* Priority */}
            <div style={{position:'relative'}}>
              <select value={priority} onChange={e=>setPriority(e.target.value)}
                style={{padding:'9px 32px 9px 12px',border:`1.5px solid ${priority?'#4F46E5':'#E2E8F0'}`,
                  borderRadius:'8px',fontSize:'13px',fontFamily: 'inherit',
                  outline:'none',background:'#fff',cursor:'pointer',
                  color:priority?'#1E293B':'#6B7280',fontWeight:priority?'600':'400',
                  minWidth:'155px',transition:'all 0.15s'}}>
                <option value="">All Priorities</option>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round"
                style={{position:'absolute',right:'10px',top:'50%',
                  transform:'translateY(-50%)',pointerEvents:'none'}}>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>

            {/* Sort */}
            <div style={{position:'relative'}}>
              <select value={sort} onChange={e=>setSort(e.target.value)}
                style={{padding:'9px 32px 9px 12px',border:'1.5px solid #E2E8F0',
                  borderRadius:'8px',fontSize:'13px',fontFamily: 'inherit',
                  outline:'none',background:'#fff',cursor:'pointer',
                  color:'#6B7280',minWidth:'165px',transition:'all 0.15s'}}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="priority">By priority</option>
                <option value="sla">By deadline</option>
              </select>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round"
                style={{position:'absolute',right:'10px',top:'50%',
                  transform:'translateY(-50%)',pointerEvents:'none'}}>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>

            {/* View toggle */}
            <div style={{display:'flex',border:'1.5px solid #E2E8F0',
              borderRadius:'8px',overflow:'hidden',flexShrink:0}}>
              {[
                {m:'list',svg:<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>},
                {m:'grid',svg:<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>},
              ].map(v=>(
                <button key={v.m} onClick={()=>setView(v.m)}
                  title={v.m==='list'?'List view':'Grid view'}
                  style={{padding:'8px 11px',
                    background:view===v.m?'#4F46E5':'transparent',
                    color:view===v.m?'#fff':'#6B7280',border:'none',
                    cursor:'pointer',display:'flex',alignItems:'center',
                    transition:'all 0.15s'}}>
                  {v.svg}
                </button>
              ))}
            </div>

            {/* Clear */}
            {hasFilter&&(
              <button onClick={clear}
                style={{padding:'9px 14px',background:'#FEF2F2',color:'#DC2626',
                  border:'1px solid #FECACA',borderRadius:'8px',fontSize:'12px',
                  fontWeight:'700',cursor:'pointer',fontFamily:'inherit',
                  whiteSpace:'nowrap',flexShrink:0}}>
                ✕ Clear
              </button>
            )}
          </div>

          {/* Active filter pills */}
          {(tab||priority)&&(
            <div style={{display:'flex',gap:'6px',marginTop:'10px',
              paddingTop:'10px',borderTop:'1px solid #F1F5F9',flexWrap:'wrap',
              alignItems:'center'}}>
              <span style={{fontSize:'11px',color:'#9CA3AF',fontWeight:'600',
}}>
                Active:
              </span>
              {tab&&(
                <span style={{background:'#EEF2FF',color:'#4F46E5',padding:'3px 10px',
                  borderRadius:'999px',fontSize:'12px',fontWeight:'600',
                  display:'flex',alignItems:'center',gap:'5px'}}>
                  {tab === 'ResolvedOrClosed' ? 'Resolved / Closed' : tab}
                  <button onClick={()=>setTab('')}
                    style={{background:'none',border:'none',color:'#4F46E5',
                      cursor:'pointer',padding:'0',fontSize:'14px',
                      lineHeight:'1',fontWeight:'700'}}>✕</button>
                </span>
              )}
              {priority&&(
                <span style={{background:'#FEF3C7',color:'#92400E',padding:'3px 10px',
                  borderRadius:'999px',fontSize:'12px',fontWeight:'600',
                  display:'flex',alignItems:'center',gap:'5px'}}>
                  {priority}
                  <button onClick={()=>setPriority('')}
                    style={{background:'none',border:'none',color:'#92400E',
                      cursor:'pointer',padding:'0',fontSize:'14px',
                      lineHeight:'1',fontWeight:'700'}}>✕</button>
                </span>
              )}
            </div>
          )}
        </div>

        {/* ──── EMPTY STATE ──── */}
        {filtered.length===0&&(
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'12px',padding:'64px 24px',textAlign:'center',
            boxShadow:'0 1px 3px rgba(0,0,0,0.04)',animation:'fadeIn 0.3s ease'}}>
            <div style={{fontSize:'18px',fontWeight:'700',color:'#1E293B',
              marginBottom:'8px',fontFamily: 'inherit'}}>
              {tickets.length===0?'No tickets yet':'No tickets match your filters'}
            </div>
            <div style={{fontSize:'14px',color:'#9CA3AF',marginBottom:'20px'}}>
              {tickets.length===0
                ?'Raise your first support ticket to get started'
                :'Try adjusting or clearing your search filters'}
            </div>
            {tickets.length===0?(
              <button onClick={()=>navigate('/client/tickets/new')}
                style={{padding:'11px 22px',background:'#4F46E5',color:'#fff',
                  border:'none',borderRadius:'8px',fontSize:'13px',fontWeight:'700',
                  cursor:'pointer',fontFamily:'inherit',
                  boxShadow:'0 4px 12px rgba(79,70,229,0.3)'}}>
                Raise a ticket
              </button>
            ):(
              <button onClick={clear}
                style={{padding:'10px 20px',background:'#F3F4F6',color:'#374151',
                  border:'1px solid #E5E7EB',borderRadius:'8px',fontSize:'13px',
                  fontWeight:'600',cursor:'pointer',fontFamily:'inherit'}}>
                Clear All Filters
              </button>
            )}
          </div>
        )}

        {/* ──── LIST VIEW ──── */}
        {view==='list'&&filtered.length>0&&(
          <div style={{background:'#fff',border:'1px solid #E2E8F0',
            borderRadius:'10px',overflowX:'auto'}}>
            <table className="ticket-table ticket-table-stack">
              <tbody>
                {visibleFiltered.map((t) => {
                  const ticketId = getTicketId(t);
                  return (
                    <tr key={ticketId} onClick={() => navigate(`/client/tickets/${ticketId}`)}>
                      <td className="ticket-id">#{ticketId}</td>
                      <td className="ticket-cell">
                        <button
                          type="button"
                          className="ticket-title"
                          onClick={(e) => { e.stopPropagation(); navigate(`/client/tickets/${ticketId}`); }}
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
        {view==='grid'&&filtered.length>0&&(
          <div style={{display:'grid',
            gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',
            gap:'14px',animation:'fadeIn 0.3s ease'}}>
            {visibleFiltered.map(t=>{
              const ticketId = getTicketId(t);
              return (
                <div key={ticketId}
                  onClick={() => navigate(`/client/tickets/${ticketId}`)}
                  style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: '10px',
                    padding: '16px 18px', cursor: 'pointer' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span className="ticket-id">#{ticketId}</span>
                    <StatusBadge status={t.StatusName} />
                  </div>
                  <button
                    type="button"
                    className="ticket-title"
                    onClick={(e) => { e.stopPropagation(); navigate(`/client/tickets/${ticketId}`); }}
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

        {hasMore && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '14px' }}>
            <button
              type="button"
              onClick={() => {
                if (loadingMore) return;
                setLoadingMore(true);
                fetchTickets(page + 1, true);
              }}
              disabled={loadingMore}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                border: '1px solid #D1D5DB',
                background: '#fff',
                color: '#374151',
                cursor: loadingMore ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: '600',
                fontFamily: 'inherit',
              }}
            >
              {loadingMore ? 'Loading...' : 'Load More Tickets'}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}


