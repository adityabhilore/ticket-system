import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts';
import useAuth from '../../hooks/useAuth';
import reportService from '../../services/reportService';
import ticketService from '../../services/ticketService';
import { showError } from '../../utils/helpers';
import { isOverdue, isFinished } from '../../utils/sla';
import { STATUS_COLORS, PRIORITY_COLORS } from '../../constants/statusConfig';
import StatStrip from '../../components/ui/StatStrip';
import { StatusBadge, PriorityLabel, SlaMeter } from '../../components/ui/TicketLabels';
import '../../styles/main.css';

const PIE_COLORS = ['#EF4444', '#F59E0B', '#10B981', '#6B7280', '#8B5CF6'];

/** One point per day, including days without tickets. */
const fillLast7Days = (rows) => {
  const counts = Object.fromEntries(
    rows.map((row) => [new Date(row.date).toDateString(), Number(row.created) || 0])
  );
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - 6 + index);
    return { date: day.toISOString(), created: counts[day.toDateString()] || 0 };
  });
};

const Dashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [ticketTrend, setTicketTrend] = useState([]);
  const [byStatus, setByStatus] = useState([]);
  const [byPriority, setByPriority] = useState([]);
  const [recentTickets, setRecentTickets] = useState([]);
  const [engineerStats, setEngineerStats] = useState([]);
  const [engineerTickets, setEngineerTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const dashboardData = await reportService.getDashboard();
      setStats(dashboardData);

      if (user?.role === 'Engineer') {
        const ownTickets = await ticketService.getTickets().catch(() => []);
        setEngineerTickets(Array.isArray(ownTickets) ? ownTickets : []);
      }

      // Fetch additional data for Manager view
      if (user?.role === 'Manager') {
        const [trend, status, priority, recent, engineers] = await Promise.all([
          reportService.getTicketTrend().catch(() => []),
          reportService.getByStatus().catch(() => []),
          reportService.getByPriority().catch(() => []),
          reportService.getRecentTickets().catch(() => []),
          reportService.getEngineerStats().catch(() => []),
        ]);
        setTicketTrend(fillLast7Days(trend || []));
        setByStatus(status || []);
        setByPriority(priority || []);
        setRecentTickets(recent || []);
        setEngineerStats(engineers || []);
      }
    } catch (err) {
      setError(showError(err));
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const formatDateTime = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Calculate totals for Manager view
  const getTotalOverdue = () => {
    if (!Array.isArray(stats)) return 0;
    return stats.reduce((sum, c) => sum + (parseInt(c.OverdueTickets) || 0), 0);
  };

  const getTotalTickets = () => {
    if (!Array.isArray(stats)) return 0;
    return stats.reduce((sum, c) => sum + (parseInt(c.TotalTickets) || 0), 0);
  };

  const getTotalClosed = () => {
    if (!Array.isArray(stats)) return 0;
    return stats.reduce((sum, c) => sum + (parseInt(c.ClosedTickets) || 0), 0);
  };

  const getTicketDate = (ticket, field) => {
    const value = ticket?.[field];
    return value ? new Date(value) : null;
  };

  const isResolvedTicket = isFinished;
  const isActiveTicket = (ticket) => !isResolvedTicket(ticket);

  const engineerResolvedTickets = engineerTickets.filter(isResolvedTicket);
  const engineerActiveTickets = engineerTickets.filter(isActiveTicket);
  const engineerOverdueTickets = engineerTickets.filter((ticket) => isOverdue(ticket));

  const finishedOnTime = engineerResolvedTickets.filter(
    (ticket) => new Date(ticket.UpdatedAt) <= new Date(ticket.SLADeadline)
  ).length;

  const nextTickets = [...engineerActiveTickets]
    .sort((a, b) => new Date(a.SLADeadline) - new Date(b.SLADeadline))
    .slice(0, 5);

  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const resolvedThisWeek = engineerResolvedTickets.filter((ticket) => {
    const updatedAt = getTicketDate(ticket, 'UpdatedAt');
    return updatedAt && updatedAt >= weekAgo;
  }).length;

  const resolvedThisMonth = engineerResolvedTickets.filter((ticket) => {
    const updatedAt = getTicketDate(ticket, 'UpdatedAt');
    return updatedAt && updatedAt >= monthStart;
  }).length;

  if (loading) {
    return <div className="spinner">Loading...</div>;
  }

  return (
      <div style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
        {/* Page Header */}
        <div className="page-header">
          <div>
            <h1 className="page-title">Dashboard</h1>
            <p className="page-welcome">Welcome back, {user?.name}</p>
          </div>
        </div>

        <div className="page-content-wrapper">
          {error && (
            <div className="alert alert-danger">
              {error}
            </div>
          )}
      {/* Non-Manager View */}
      {stats && user?.role !== 'Manager' && (
        <>
          <StatStrip
            items={[
              { label: 'My tickets', tone: 'indigo', value: engineerTickets.length, to: '/tickets' },
              { label: 'Still open', tone: 'blue', value: engineerTickets.length - engineerResolvedTickets.length, to: '/tickets?status=active' },
              { label: 'Overdue', value: engineerOverdueTickets.length, alert: true, to: '/tickets?overdue=1' },
              { label: 'Resolved or closed', tone: 'green', value: engineerResolvedTickets.length, to: '/tickets?status=finished' },
            ]}
          />

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Work on these next</h2>
              <button type="button" className="row-action" onClick={() => navigate('/tickets')}>View all my tickets</button>
            </div>
            <table className="ticket-table ticket-table-stack">
              <tbody>
                {nextTickets.map((ticket) => (
                  <tr key={ticket.TicketID} onClick={() => navigate(`/tickets/${ticket.TicketID}`)}>
                    <td className="ticket-id">#{ticket.TicketID}</td>
                    <td className="ticket-cell">
                      <button type="button" className="ticket-title">{ticket.Title}</button>
                      <div className="ticket-meta">{ticket.CompanyName}</div>
                    </td>
                    <td><PriorityLabel priority={ticket.PriorityName} /></td>
                    <td><StatusBadge status={ticket.StatusName} /></td>
                    <td><SlaMeter ticket={ticket} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {nextTickets.length === 0 && <p className="report-empty">You have no open tickets.</p>}
          </div>

          <div className="dashboard-charts-row">
            <div className="card">
              <h2 className="card-title">Open tickets by priority</h2>
              <dl className="fact-list">
                {['Critical', 'High', 'Medium', 'Low'].map((priority) => (
                  <div key={priority}>
                    <dt><PriorityLabel priority={priority} /></dt>
                    <dd>{engineerActiveTickets.filter((ticket) => ticket.PriorityName === priority).length}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="card">
              <h2 className="card-title">Finished tickets</h2>
              <dl className="fact-list">
                <div><dt>Last 7 days</dt><dd>{resolvedThisWeek}</dd></div>
                <div><dt>This month</dt><dd>{resolvedThisMonth}</dd></div>
                <div><dt>Finished on time</dt><dd>{finishedOnTime} of {engineerResolvedTickets.length}</dd></div>
              </dl>
            </div>
          </div>
        </>
      )}

      {/* Manager View - Enhanced Dashboard */}
      {stats && user?.role === 'Manager' && (
        <>
          <StatStrip
            items={[
              { label: 'Total tickets', tone: 'indigo', value: getTotalTickets(), to: '/tickets' },
              { label: 'Overdue', value: getTotalOverdue(), alert: true, to: '/overdue' },
              { label: 'Closed', tone: 'green', value: getTotalClosed() },
              { label: 'Active companies', tone: 'teal', value: Array.isArray(stats) ? stats.length : 0 },
            ]}
          />

          {/* Charts Row */}
          <div className="dashboard-charts-row">
            {/* Ticket Trend Chart */}
            <div className="card chart-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Ticket Trend</h2>
                  <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>Last 7 days</p>
                </div>
              </div>
              <div className="chart-container">
                {ticketTrend.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <LineChart data={ticketTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis
                        dataKey="date"
                        tickFormatter={formatDate}
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={{ stroke: '#E5E7EB' }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={{ stroke: '#E5E7EB' }}
                      />
                      <Tooltip
                        labelFormatter={formatDate}
                        contentStyle={{
                          background: '#fff',
                          border: '1px solid #E5E7EB',
                          borderRadius: '8px',
                          fontSize: '13px',
                        }}
                      />
                      <Line
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="created"
                        stroke="#4F46E5"
                        strokeWidth={2}
                        dot={{ fill: '#4F46E5', strokeWidth: 2, r: 4 }}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="chart-empty">No trend data available</div>
                )}
              </div>
            </div>

            {/* Status Donut Chart */}
            <div className="card chart-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Tickets by Status</h2>
                  <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>Current distribution</p>
                </div>
              </div>
              <div className="chart-container">
                {byStatus.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'space-between' }}>
                    <ResponsiveContainer width="100%" height={180}>
                      <PieChart>
                        <Pie
                          isAnimationActive={false}
                          data={byStatus}
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={75}
                          paddingAngle={2}
                          dataKey="count"
                          nameKey="status"
                        >
                          {byStatus.map((entry, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={STATUS_COLORS[entry.status]?.dot || PIE_COLORS[index % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            background: '#fff',
                            border: '1px solid #E5E7EB',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                          formatter={(value, name, props) => [
                            value,
                            `${props.payload.status}: ${((value / byStatus.reduce((sum, item) => sum + item.count, 0)) * 100).toFixed(0)}%`
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    {/* Compact Legend - 2 Columns */}
                    <div style={{ 
                      display: 'grid', 
                      gridTemplateColumns: 'repeat(2, 1fr)',
                      gap: '6px',
                      width: '100%',
                      marginTop: '8px'
                    }}>
                      {byStatus.map((entry, index) => {
                        const total = byStatus.reduce((sum, item) => sum + item.count, 0);
                        const percent = total > 0 ? ((entry.count / total) * 100).toFixed(0) : 0;
                        return (
                          <div key={`legend-${index}`} style={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: '4px',
                            padding: '4px',
                            fontSize: '10px'
                          }}>
                            <div style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '2px',
                              background: STATUS_COLORS[entry.status]?.dot || PIE_COLORS[index % PIE_COLORS.length],
                              flexShrink: 0
                            }}/>
                            <div>
                              <span style={{ fontWeight: '600', color: '#1F2937' }}>{entry.status}</span>
                              <span style={{ color: '#6B7280', marginLeft: '2px' }}>({percent}%)</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="chart-empty">No status data available</div>
                )}
              </div>
            </div>
          </div>

          {/* Second Row - Priority Chart & Engineers */}
          <div className="dashboard-charts-row">
            {/* Priority Bar Chart */}
            <div className="card chart-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Tickets by Priority</h2>
                  <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>Active tickets only</p>
                </div>
              </div>
              <div className="chart-container">
                {byPriority.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={byPriority} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={{ stroke: '#E5E7EB' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="priority"
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        axisLine={{ stroke: '#E5E7EB' }}
                        width={80}
                      />
                      <Tooltip
                        contentStyle={{
                          background: '#fff',
                          border: '1px solid #E5E7EB',
                          borderRadius: '8px',
                          fontSize: '13px',
                        }}
                      />
                      <Bar isAnimationActive={false} dataKey="count" radius={[0, 4, 4, 0]}>
                        {byPriority.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={PRIORITY_COLORS[entry.priority]?.dot || '#4F46E5'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="chart-empty">No priority data available</div>
                )}
              </div>
            </div>

            {/* Top Engineers Table */}
            <div className="card chart-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Top Engineers</h2>
                  <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>By resolved tickets</p>
                </div>
              </div>
              <div className="engineer-table">
                {engineerStats.length > 0 ? (
                  <table>
                    <thead>
                      <tr>
                        <th>Engineer</th>
                        <th>Assigned</th>
                        <th>Resolved</th>
                      </tr>
                    </thead>
                    <tbody>
                      {engineerStats.map((eng, idx) => (
                        <tr key={eng.UserID || idx}>
                          <td className="engineer-name">
                            <span className="engineer-rank">{idx + 1}</span>
                            {eng.Name}
                          </td>
                          <td>{parseInt(eng.assigned) || 0}</td>
                          <td>
                            <span className="badge badge-success">{parseInt(eng.resolved) || 0}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="chart-empty">No engineer data available</div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Row - Recent Tickets & Company SLA */}
          <div className="dashboard-charts-row">
            {/* Recent Tickets Feed */}
            <div className="card chart-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Recent Tickets</h2>
                  <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>Last 5 created</p>
                </div>
              </div>
              <div className="recent-tickets-list">
                {recentTickets.length > 0 ? (
                  recentTickets.map((ticket) => (
                    <div
                      key={ticket.TicketID}
                      className="recent-ticket-item"
                      onClick={() => navigate(`/tickets/${ticket.TicketID}`)}
                    >
                      <div className="recent-ticket-header">
                        <span className="recent-ticket-id">#{ticket.TicketID}</span>
                        <StatusBadge status={ticket.StatusName} />
                      </div>
                      <div className="recent-ticket-title">{ticket.Title}</div>
                      <div className="recent-ticket-meta">
                        <span>{ticket.CompanyName}</span>
                        <span>•</span>
                        <span>{formatDateTime(ticket.CreatedAt)}</span>
                        {ticket.IsOverdue ? (
                          <span className="badge badge-danger" style={{ marginLeft: '8px', padding: '2px 6px', fontSize: '11px' }}>Overdue</span>
                        ) : null}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="chart-empty">No recent tickets</div>
                )}
              </div>
            </div>

            {/* Company SLA Health */}
            <div className="card chart-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Company SLA Health</h2>
                  <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>Overdue tickets per company</p>
                </div>
              </div>
              <div className="sla-health-list">
                {Array.isArray(stats) && stats.length > 0 ? (
                  stats.slice(0, 5).map((company) => {
                    const total = parseInt(company.TotalTickets) || 0;
                    const overdue = parseInt(company.OverdueTickets) || 0;
                    const healthPercent = total > 0 ? Math.round(((total - overdue) / total) * 100) : 100;
                    const healthClass = healthPercent >= 90 ? 'healthy' : healthPercent >= 70 ? 'warning' : 'critical';
                    return (
                      <div key={company.CompanyID} className="sla-health-item">
                        <div className="sla-health-header">
                          <span className="sla-health-company">{company.Name}</span>
                          <span className={`sla-health-percent ${healthClass}`}>{healthPercent}%</span>
                        </div>
                        <div className="sla-health-bar">
                          <div
                            className={`sla-health-fill ${healthClass}`}
                            style={{ width: `${healthPercent}%` }}
                          />
                        </div>
                        <div className="sla-health-stats">
                          <span>{total} total</span>
                          <span>{overdue} overdue</span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="chart-empty">No company data available</div>
                )}
              </div>
            </div>
          </div>

          {/* Company Overview Table */}
          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Company Overview</h2>
                <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '13px' }}>Performance metrics for all companies</p>
              </div>
            </div>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Total Tickets</th>
                    <th>Open</th>
                    <th>Closed</th>
                    <th>Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.isArray(stats) && stats.map((company) => (
                    <tr key={company.CompanyID}>
                      <td className="company-name">{company.Name}</td>
                      <td>{parseInt(company.TotalTickets) || 0}</td>
                      <td>
                        <span className="badge badge-in-progress">{parseInt(company.OpenTickets) || 0}</span>
                      </td>
                      <td>
                        <span className="badge badge-closed">{parseInt(company.ClosedTickets) || 0}</span>
                      </td>
                      <td>
                        {(parseInt(company.OverdueTickets) || 0) > 0 ? (
                          <span className="badge badge-overdue">{parseInt(company.OverdueTickets)}</span>
                        ) : (
                          <span className="badge badge-closed">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
        </div>
      </div>
    );
  };

  export default Dashboard;
