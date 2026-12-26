import React, { useState, useEffect, useCallback } from 'react';
import api from '../../services/api';
import { STATUS_COLORS, PRIORITY_COLORS } from '../../constants/statusConfig';
import { isFinished, isOverdue, formatDuration } from '../../utils/sla';
import StatStrip from '../../components/ui/StatStrip';
import ExportButtons from '../../components/ui/ExportButtons';
import { StatusBadge, PriorityLabel } from '../../components/ui/TicketLabels';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function PortalReports() {
  const [range, setRange] = useState(30);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/tickets');
      const now = new Date();
      const cutoff = new Date(now.getTime() - range * 24 * 60 * 60 * 1000);
      const data = Array.isArray(res.data?.data) ? res.data.data : [];
      const filtered = data.filter(t => {
        const createdDate = new Date(t.CreatedAt || t.createdAt);
        return createdDate >= cutoff;
      });
      setTickets(filtered);
    } catch(err) {
      console.error('Failed to fetch tickets', err);
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const statusCounts = { Open: 0, 'In Progress': 0, 'On Hold': 0, Reopened: 0, Resolved: 0, Closed: 0 };
  const priorityCounts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  let slaMet = 0;

  tickets.forEach((ticket) => {
    if (ticket.StatusName in statusCounts) statusCounts[ticket.StatusName]++;
    if (ticket.PriorityName in priorityCounts) priorityCounts[ticket.PriorityName]++;
    if (isFinished(ticket) && new Date(ticket.UpdatedAt) <= new Date(ticket.SLADeadline)) slaMet++;
  });
  const overdueCount = tickets.filter((ticket) => isOverdue(ticket)).length;

  const chartData = (() => {
    if (tickets.length === 0) {
      if (range <= 7) {
        return Array.from({length: range}, (_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - (range - 1 - i));
          return {name: d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'}), tickets: 0};
        });
      } else if (range <= 30) {
        return [{name: 'Week 1', tickets: 0}, {name: 'Week 2', tickets: 0}, {name: 'Week 3', tickets: 0}, {name: 'Week 4', tickets: 0}];
      } else if (range <= 90) {
        return Array.from({length: 13}, (_, i) => ({name: `W${i+1}`, tickets: 0}));
      } else {
        return Array.from({length: 12}, (_, i) => ({name: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][i], tickets: 0}));
      }
    }

    const now = new Date();
    const msPerDay = 24 * 60 * 60 * 1000;

    if (range <= 7) {
      // Daily breakdown - last 7/fewer days
      const dailyData = {};
      for (let i = range - 1; i >= 0; i--) {
        const d = new Date(now.getTime() - i * msPerDay);
        const key = d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
        dailyData[key] = 0;
      }
      
      tickets.forEach(t => {
        const created = new Date(t.CreatedAt || t.createdAt);
        const key = created.toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
        if (dailyData.hasOwnProperty(key)) dailyData[key]++;
      });
      
      return Object.entries(dailyData).map(([name, count]) => ({name, tickets: count}));
    } else if (range <= 30) {
      // Weekly breakdown
      const weekStarts = [];
      for (let i = 3; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 7 * msPerDay);
        weekStarts.push({start: new Date(d.getTime() - (d.getDay()) * msPerDay), name: `Week ${4-i}`});
      }
      
      return weekStarts.map(w => ({
        name: w.name,
        tickets: tickets.filter(t => {
          const d = new Date(t.CreatedAt || t.createdAt);
          const weekEnd = new Date(w.start.getTime() + 7 * msPerDay);
          return d >= w.start && d < weekEnd;
        }).length
      }));
    } else if (range <= 90) {
      // 13-week view
      const weeks = [];
      for (let i = 12; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 7 * msPerDay);
        weeks.push({start: new Date(d.getTime() - (d.getDay()) * msPerDay), name: `W${13-i}`});
      }
      
      return weeks.map(w => ({
        name: w.name,
        tickets: tickets.filter(t => {
          const d = new Date(t.CreatedAt || t.createdAt);
          const weekEnd = new Date(w.start.getTime() + 7 * msPerDay);
          return d >= w.start && d < weekEnd;
        }).length
      }));
    } else {
      // 12-month view
      const months = [];
      for (let i = 11; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        d.setDate(1);
        months.push({start: new Date(d), end: new Date(d.getFullYear(), d.getMonth() + 1, 0), name: d.toLocaleDateString('en-US', {month: 'short'})});
      }
      
      return months.map(m => ({
        name: m.name,
        tickets: tickets.filter(t => {
          const d = new Date(t.CreatedAt || t.createdAt);
          return d >= m.start && d <= m.end;
        }).length
      }));
    }
  })();

  const statusData = Object.entries(statusCounts)
    .map(([name, value]) => ({ name, value }))
    .filter((entry) => entry.value > 0);
  const priorityData = Object.entries(priorityCounts).map(([name, value]) => ({name, value}));

  const totalResolved = statusCounts.Resolved + statusCounts.Closed;
  const slaPercent = totalResolved > 0 ? Math.round((slaMet / totalResolved) * 100) : 0;

  /** Average time from raised to resolved, or null when none are resolved yet. */
  const getAverageTime = (priority) => {
    const done = tickets.filter((ticket) => ticket.PriorityName === priority && isFinished(ticket));
    if (done.length === 0) return null;
    const total = done.reduce(
      (sum, ticket) => sum + (new Date(ticket.UpdatedAt) - new Date(ticket.CreatedAt)),
      0
    );
    return formatDuration(total / done.length);
  };

  return (
    <div style={{fontFamily: 'inherit'}}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Reports</h1>
          <p className="page-welcome">Tickets raised in the period you choose</p>
        </div>
        <ExportButtons days={range} />
      </div>

      <div className="page-content-wrapper">
      
      {loading ? (
        <div style={{textAlign:'center',padding:'40px',color:'#9CA3AF'}}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2" style={{margin:'0 auto 8px',animation:'spin 1s linear infinite'}}>
            <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.88"/>
          </svg>
          Loading reports...
        </div>
      ) : (
        <>
          <StatStrip
            items={[
              { label: 'Tickets raised', tone: 'indigo', value: tickets.length },
              { label: 'Resolved or closed', tone: 'green', value: totalResolved },
              { label: 'Resolved on time', tone: 'teal', value: totalResolved > 0 ? `${slaPercent}%` : '–' },
              { label: 'Overdue now', value: overdueCount, alert: true },
            ]}
          />

          {/* Date Range Filter */}
          <div style={{background:'#fff',border:'1px solid #E2E8F0',borderRadius:'12px',padding:'14px 16px',marginBottom:'24px',boxShadow:'0 1px 3px rgba(0,0,0,0.06)'}}>
            <div style={{display:'flex',alignItems:'center',gap:'12px'}}>
              <label style={{fontSize:'13px',fontWeight:'600',color:'#6B7280',whiteSpace:'nowrap'}}>Filter by date:</label>
              <div style={{position:'relative',minWidth:'180px'}}>
                <select value={range} onChange={e => setRange(parseInt(e.target.value))}
                  style={{width:'100%',padding:'9px 32px 9px 12px',border:'1.5px solid #E2E8F0',borderRadius:'8px',fontSize:'13px',fontFamily: 'inherit',outline:'none',background:'#fff',cursor:'pointer',appearance:'none',color:'#1E293B',fontWeight:'600',transition:'border-color 0.15s',borderColor:'#4F46E5'}}
                  onFocus={e=>e.target.style.borderColor='#4F46E5'}
                  onBlur={e=>e.target.style.borderColor='#E2E8F0'}>
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={90}>Last 90 days</option>
                  <option value={365}>Last year</option>
                </select>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" style={{position:'absolute',right:'10px',top:'50%',transform:'translateY(-50%)',pointerEvents:'none'}}>
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </div>
            </div>
          </div>

          {/* Charts Row */}
          <div className="chart-row">
            {/* Line Chart */}
            <div className="portal-chart-card">
              <h3 style={{fontSize:'14px',fontWeight:'700',color:'#1E293B',marginBottom:'12px'}}>Ticket Volume Trend</h3>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="name" tick={{fontSize:11}} />
                  <YAxis allowDecimals={false} tick={{fontSize:11}} />
                  <Tooltip contentStyle={{background:'#FFF',border:'1px solid #E5E7EB',borderRadius:'4px'}} />
                  <Line isAnimationActive={false} type="monotone" dataKey="tickets" stroke="#4F46E5" dot={{r:4}} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Pie Chart - Status */}
            <div className="portal-chart-card">
              <h3 style={{fontSize:'14px',fontWeight:'700',color:'#1E293B',marginBottom:'12px'}}>By Status</h3>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie isAnimationActive={false} data={statusData} cx="50%" cy="50%" innerRadius={40} outerRadius={70} paddingAngle={2} dataKey="value">
                    {statusData.map((entry) => <Cell key={entry.name} fill={STATUS_COLORS[entry.name].dot} />)}
                  </Pie>
                  <Tooltip formatter={v => v} />
                </PieChart>
              </ResponsiveContainer>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '4px 12px', fontSize: '12px' }}>
                {statusData.map(({ name, value }) => (
                  <span key={name}>
                    <span className="ui-status-dot" style={{ display: 'inline-block', marginRight: '5px', background: STATUS_COLORS[name].dot }} />
                    {name} {value}
                  </span>
                ))}
              </div>
            </div>

            {/* Bar Chart - Priority */}
            <div className="portal-chart-card">
              <h3 style={{fontSize:'14px',fontWeight:'700',color:'#1E293B',marginBottom:'12px'}}>By Priority</h3>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={priorityData} margin={{top:10,right:10,left:-20,bottom:10}}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="name" tick={{fontSize:10}} />
                  <YAxis allowDecimals={false} tick={{fontSize:11}} />
                  <Tooltip contentStyle={{background:'#FFF',border:'1px solid #E5E7EB',borderRadius:'4px'}} />
                  <Bar isAnimationActive={false} dataKey="value" fill="#4F46E5" radius={[4,4,0,0]}>
                    {priorityData.map((entry) => <Cell key={entry.name} fill={PRIORITY_COLORS[entry.name].dot} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Resolution Time */}
          <div className="portal-card" style={{ marginBottom: '20px' }}>
            <h3 className="portal-card-title">Average time to resolve, by priority</h3>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))',gap:'12px',marginTop:'12px'}}>
              {['Critical','High','Medium','Low'].map(priority => {
                return (
                  <div key={priority}>
                    <PriorityLabel priority={priority} />
                    <div style={{ marginTop: '4px', fontSize: '20px', fontWeight: '600' }}>
                      {getAverageTime(priority) || '–'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* History Table */}
          <div className="portal-card">
            <h3 className="portal-card-title">Ticket History</h3>
            <div style={{overflowX:'auto'}}>
              <table className="portal-history-table ticket-table">
                <thead>
                  <tr>
                    <th>Ticket ID</th>
                    <th>Title</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.slice(0, 10).map((t) => (
                    <tr key={t.TicketID || t.TicketId}>
                      <td className="ticket-id">#{t.TicketID || t.TicketId}</td>
                      <td>{t.Title}</td>
                      <td><PriorityLabel priority={t.PriorityName} /></td>
                      <td><StatusBadge status={t.StatusName} /></td>
                      <td>{new Date(t.CreatedAt).toLocaleDateString('en-IN')}</td>
                      <td style={{ color: isOverdue(t) ? 'var(--alert)' : undefined }}>
                        {t.SLADeadline ? new Date(t.SLADeadline).toLocaleDateString('en-IN') : '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {tickets.length === 0 && (
                <div style={{padding:'40px',textAlign:'center',color:'#9CA3AF'}}>
                  No tickets in this period
                </div>
              )}
            </div>
          </div>
        </>
      )}
      </div>
    </div>
  );
}

