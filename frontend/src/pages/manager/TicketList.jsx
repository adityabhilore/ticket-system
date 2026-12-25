import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuth from '../../hooks/useAuth';
import api from '../../services/api';
import { StatusBadge, PriorityLabel, SlaMeter } from '../../components/ui/TicketLabels';

const ProfessionalSelect = ({ value, onChange, options, placeholder }) => {
  const [searchText, setSearchText] = useState('');

  const filtered = options.filter((opt) =>
    opt.toLowerCase().includes(searchText.toLowerCase())
  );

  return (
    <div style={{ width: '100%' }}>
      <input
        type="text"
        placeholder="Search..."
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
          maxHeight: '180px',
          overflowY: 'auto',
          border: '1px solid #E5E7EB',
          borderTop: 'none',
          borderRadius: '0 0 8px 8px',
        }}
      >
        <div
          onClick={() => onChange('')}
          style={{
            padding: '10px 12px',
            cursor: 'pointer',
            backgroundColor: value === '' ? '#EEF2FF' : '#fff',
            borderLeft: value === '' ? '4px solid #4338CA' : '4px solid transparent',
            color: '#374151',
            fontWeight: value === '' ? '600' : '500',
            fontSize: '14px',
            transition: 'all 0.15s',
          }}
        >
          {placeholder || 'All'}
        </div>

        {filtered.length === 0 ? (
          <div style={{ padding: '12px', color: '#9CA3AF', textAlign: 'center', fontSize: '13px' }}>
            No options found
          </div>
        ) : (
          filtered.map((opt) => (
            <div
              key={opt}
              onClick={() => onChange(opt)}
              style={{
                padding: '10px 12px',
                cursor: 'pointer',
                backgroundColor: value === opt ? '#F3F4F6' : '#fff',
                borderLeft: value === opt ? '4px solid #4338CA' : '4px solid transparent',
                color: value === opt ? '#1F2937' : '#6B7280',
                fontWeight: value === opt ? '600' : '400',
                fontSize: '14px',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#F9FAFB';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = value === opt ? '#F3F4F6' : '#fff';
              }}
            >
              {opt}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default function TicketList() {
  const { user } = useAuth();
  const navigate  = useNavigate();
  const isManager  = user?.role === 'Manager';
  const PAGE_SIZE = 25;

  const [tickets, setTickets]       = useState([]);
  const [allTicketCache, setAllTicketCache] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [openFilterKey, setOpenFilterKey] = useState(null);
  const [columnFilters, setColumnFilters] = useState({
    id: '',
    title: '',
    company: '',
    priority: '',
    status: '',
    assignedTo: '',
  });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchTickets(1, false); }, []);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (!e.target.closest('.header-filter-wrap')) setOpenFilterKey(null);
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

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

  const finalFiltered = tickets.filter((t) => {
    const idText = String(t.TicketID || '').toLowerCase();
    const titleText = (t.Title || '').toLowerCase();
    const companyText = (t.CompanyName || '').toLowerCase();
    const priorityText = (t.PriorityName || '').toLowerCase();
    const statusText = (t.StatusName || '').toLowerCase();
    const assignedText = (t.AssignedToName || '').toLowerCase();

    const matchId = !columnFilters.id || idText.includes(columnFilters.id.toLowerCase().replace('#', ''));
    const matchTitle = !columnFilters.title || titleText.includes(columnFilters.title.toLowerCase());
    const matchCompany = !columnFilters.company || companyText === columnFilters.company.toLowerCase();
    const matchPriority = !columnFilters.priority || priorityText === columnFilters.priority.toLowerCase();
    const matchStatus = !columnFilters.status || statusText === columnFilters.status.toLowerCase();
    const matchAssigned = !columnFilters.assignedTo || assignedText.includes(columnFilters.assignedTo.toLowerCase());

    return matchId && matchTitle && matchCompany && matchPriority && matchStatus && matchAssigned;
  });

  const visibleFiltered = finalFiltered;

  const uniqueCompanies = [...new Set(tickets.map((t) => t.CompanyName).filter(Boolean))].sort();
  const uniquePriorities = [...new Set(tickets.map((t) => t.PriorityName).filter(Boolean))].sort();
  const uniqueStatuses = [...new Set(tickets.map((t) => t.StatusName).filter(Boolean))].sort();

  const HeaderCell = ({ label, keyName, type = 'text', options = [] }) => {
    const isOpen = openFilterKey === keyName;

    return (
      <th style={{ position: 'relative', padding: '11px 14px' }}>
        <div className="header-filter-wrap" style={{ position: 'relative', display: 'inline-block' }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenFilterKey(isOpen ? null : keyName);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              font: 'inherit',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            {label}
            <span style={{ fontSize: 11, opacity: 0.8 }}>▼</span>
          </button>

          {isOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                left: 0,
                zIndex: 30,
                background: '#fff',
                border: '1px solid #E5E7EB',
                borderRadius: 10,
                minWidth: 220,
                boxShadow: '0 10px 30px rgba(0,0,0,0.12)',
                padding: '10px',
              }}
            >
              {type === 'select' ? (
                <ProfessionalSelect
                  value={columnFilters[keyName]}
                  onChange={(val) => {
                    setColumnFilters((p) => ({ ...p, [keyName]: val }));
                    setOpenFilterKey(null);
                  }}
                  options={options}
                  placeholder={`All ${label}`}
                />
              ) : (
                <input
                  type="text"
                  value={columnFilters[keyName]}
                  onChange={(e) => {
                    setColumnFilters((p) => ({ ...p, [keyName]: e.target.value }));
                  }}
                  placeholder={`Search ${label}...`}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #E2E8F0', borderRadius: '8px', fontSize: '13px', fontFamily: 'inherit', outline: 'none' }}
                  autoFocus
                />
              )}
            </div>
          )}
        </div>
      </th>
    );
  };

  return (
    <div style={{display:'flex',flexDirection:'column',height:'100%',fontFamily: 'inherit'}}>

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isManager ? 'All Tickets' : 'My Assigned Tickets'}
          </h1>
          <p className="page-welcome">
            Showing {finalFiltered.length} of {totalCount || tickets.length} tickets
          </p>
        </div>
      </div>

      <div className="page-content-wrapper" style={{fontFamily: 'inherit'}}>

      {/* Table */}
      {loading ? (
        <div style={{textAlign:'center',padding:'48px',
          color:'#9CA3AF',fontSize:'14px'}}>Loading...</div>
      ) : (
        <>
        <div className="manager-desktop-table" style={{ background: '#fff', border: '1px solid var(--line)', borderRadius: '10px' }}>
          <table className="ticket-table">
            <thead>
              <tr>
                <HeaderCell label="#" keyName="id" />
                <HeaderCell label="Title" keyName="title" />
                <HeaderCell label="Company" keyName="company" type="select" options={uniqueCompanies} />
                <HeaderCell label="Priority" keyName="priority" type="select" options={uniquePriorities} />
                <HeaderCell label="Status" keyName="status" type="select" options={uniqueStatuses} />
                <HeaderCell label="Assigned To" keyName="assignedTo" />
                <th>Time left</th>
              </tr>
            </thead>
            <tbody>
              {finalFiltered.length===0 ? (
                <tr><td colSpan="7"
                  style={{textAlign:'center',padding:'48px',
                    color:'#9CA3AF',fontSize:'14px'}}>
                  {tickets.length===0
                    ?'No tickets yet'
                    :'No tickets match filters'}
                </td></tr>
              ) : visibleFiltered.map((t) => {
                return (
                  <tr key={t.TicketID} onClick={() => navigate(`/tickets/${t.TicketID}`)}>
                    <td className="ticket-id">#{t.TicketID}</td>
                    <td>
                      <button
                        type="button"
                        className="ticket-title"
                        onClick={(e) => { e.stopPropagation(); navigate(`/tickets/${t.TicketID}`); }}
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
          {finalFiltered.length===0 ? (
            <div className="manager-mobile-card" style={{textAlign:'center',color:'#9CA3AF'}}>
              {tickets.length===0 ? 'No tickets yet' : 'No tickets match filters'}
            </div>
          ) : visibleFiltered.map((t) => {
            return (
              <div
                key={`mobile-ticket-${t.TicketID}`}
                className="manager-mobile-card"
                onClick={()=>navigate(`/tickets/${t.TicketID}`)}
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
        </>
      )}
      </div>
    </div>
  );
}
