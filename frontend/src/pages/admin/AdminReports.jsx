import React from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useLoad from '../../hooks/useLoad';
import BarList from '../../components/ui/BarList';
import ExportButtons from '../../components/ui/ExportButtons';
import PeriodButtons, { usePeriod } from '../../components/ui/PeriodButtons';
import StatStrip from '../../components/ui/StatStrip';
import { PriorityLabel, StatusBadge } from '../../components/ui/TicketLabels';
import { TicketProblem } from '../../components/ui/TicketPageParts';
import { getPriorityColor, getStatusColor } from '../../constants/statusConfig';

const BLUE = getStatusColor('Open').dot;
const GREEN = getStatusColor('Resolved').dot;
const ORANGE = getPriorityColor('High').dot;

const percent = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');
const formatHours = (hours) => {
  if (hours === null) return '–';
  if (hours < 1) return 'Under 1 hour';
  return hours < 48 ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : `${Math.round(hours / 24)} days`;
};

/** `start` is a day such as 2026-01-31, read as local time. */
const formatStep = (start, unit, long) => {
  const text = new Date(`${start}T00:00:00`).toLocaleDateString('en-IN', unit === 'month'
    ? { month: 'short', year: long ? 'numeric' : '2-digit' }
    : { day: 'numeric', month: 'short' });
  return long && unit === 'week' ? `Week from ${text}` : text;
};

function ChartTooltip({ active, payload, label, unit, series }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong>{formatStep(label, unit, true)}</strong>
      {series.map(({ key, name, color }) => (
        <div key={key}><span className="chart-key" style={{ background: color }} />{name}: {payload[0].payload[key]}</div>
      ))}
    </div>
  );
}

/** Columns per day, week or month. `stacked` puts the series on top of each other. */
function TrendChart({ title, empty, trend: { unit, points }, series, stacked }) {
  const many = points.length > 20;
  const isEmpty = points.every((point) => series.every(({ key }) => point[key] === 0));
  return (
    <div className="card">
      <h2 className="card-title">{title}</h2>
      {isEmpty ? <p className="report-empty">{empty}</p> : (
        <>
          <div className="chart-legend">
            {series.map(({ key, name, color }) => (
              <span key={key}><span className="chart-key" style={{ background: color }} />{name}</span>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={points} margin={{ top: 6, right: 4, left: -24, bottom: 0 }} barGap={many ? 1 : 2} barCategoryGap={many ? '8%' : '22%'}>
              <CartesianGrid vertical={false} stroke="#EDEFF4" />
              <XAxis dataKey="start" tickFormatter={(start) => formatStep(start, unit)} minTickGap={10}
                tick={{ fontSize: 12, fill: '#565D73' }} tickLine={false} axisLine={{ stroke: '#DFE2EA' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#565D73' }} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ fill: '#F5F6F9' }} content={<ChartTooltip unit={unit} series={series} />} />
              {series.map(({ key, color }) => (
                <Bar key={key} dataKey={key} fill={color} maxBarSize={22} isAnimationActive={false}
                  {...(stacked ? { stackId: 'all', stroke: '#fff', strokeWidth: 1 } : { radius: [4, 4, 0, 0] })} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
  );
}

function Report({ report, days }) {
  const { summary, byStatus, byPriority, companies, engineers, trend } = report;
  const when = trend.unit === 'month' ? 'last 12 months' : `last ${days} days`;
  const listOf = (filters) => `/admin/tickets?${new URLSearchParams({ ...filters, ...(days && { days }) })}`;
  const overdue = (count, filters) => (
    <td className={count > 0 ? 'is-alert' : undefined}>
      {count > 0 ? <Link to={listOf({ ...filters, overdue: '1' })}>{count}</Link> : 0}
    </td>
  );

  return (
    <>
      <StatStrip
        items={[
          { label: 'Tickets raised', tone: 'indigo', value: summary.total, to: listOf({}) },
          { label: 'Finished', tone: 'green', value: summary.finished, hint: `${percent(summary.finished, summary.total)} of these tickets`, to: listOf({ status: 'finished' }) },
          { label: 'Overdue now', value: summary.overdue, alert: true, to: listOf({ overdue: '1' }) },
          { label: 'Finished on time', tone: 'teal', value: percent(summary.onTime, summary.finished), hint: `${summary.onTime} of ${summary.finished} finished tickets` },
          { label: 'Average time to finish', tone: 'blue', value: formatHours(summary.averageHours) },
        ]}
      />

      <div className="chart-pair">
        <TrendChart title={`Raised and finished, ${when}`} empty="No tickets were raised or finished in this time." trend={trend}
          series={[{ key: 'raised', name: 'Raised', color: BLUE }, { key: 'finished', name: 'Finished', color: GREEN }]} />
        <TrendChart title={`Finished on time or late, ${when}`} empty="No tickets were finished in this time." trend={trend} stacked
          series={[{ key: 'onTime', name: 'On time', color: GREEN }, { key: 'late', name: 'Late', color: ORANGE }]} />
        {days && (
          <p className="chart-note">
            The charts count every ticket on the day it was finished, also tickets raised before this period.
            The other figures only count tickets raised in this period.
          </p>
        )}
        <details className="chart-numbers">
          <summary>Show the charts as a table</summary>
          <table className="report-table">
            <thead>
              <tr><th>{{ day: 'Day', week: 'Week', month: 'Month' }[trend.unit]}</th><th>Raised</th><th>Finished</th><th>On time</th><th>Late</th></tr>
            </thead>
            <tbody>
              {trend.points.map((point) => (
                <tr key={point.start}>
                  <td>{formatStep(point.start, trend.unit, true)}</td>
                  <td>{point.raised}</td><td>{point.finished}</td><td>{point.onTime}</td><td>{point.late}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>

      <div className="chart-pair">
        <div className="card">
          <h2 className="card-title">Tickets by status</h2>
          <BarList rows={byStatus.map(({ name, total }) => (
            { name, label: <StatusBadge status={name} />, value: total, color: getStatusColor(name).dot }))} />
        </div>
        <div className="card">
          <h2 className="card-title">Tickets by priority</h2>
          <BarList rows={byPriority.map(({ name, total }) => (
            { name, label: <PriorityLabel priority={name} />, value: total, color: getPriorityColor(name).dot }))} />
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">Companies</h2>
        <table className="report-table">
          <thead><tr><th>Company</th><th>Raised</th><th>Finished</th><th>Still open</th><th>Overdue</th></tr></thead>
          <tbody>
            {companies.map(({ id, name, total, finished, overdue: late }) => (
              <tr key={id}>
                <td><Link to={listOf({ company: id })}>{name}</Link></td>
                <td>{total}</td>
                <td>{finished}</td>
                <td>{total - finished}</td>
                {overdue(late, { company: id })}
              </tr>
            ))}
          </tbody>
        </table>
        {companies.length === 0 && <p className="report-empty">No companies yet.</p>}
      </div>

      <div className="card">
        <h2 className="card-title">Engineers</h2>
        <table className="report-table">
          <thead><tr><th>Engineer</th><th>Assigned</th><th>Finished</th><th>Share finished</th><th>Overdue</th></tr></thead>
          <tbody>
            {engineers.map(({ id, name, total, finished, overdue: late }) => (
              <tr key={id}>
                <td><Link to={listOf({ engineer: id })}>{name}</Link></td>
                <td>{total}</td>
                <td>{finished}</td>
                <td>{percent(finished, total)}</td>
                {overdue(late, { engineer: id })}
              </tr>
            ))}
          </tbody>
        </table>
        {engineers.length === 0 && <p className="report-empty">No engineers yet.</p>}
      </div>
    </>
  );
}

export default function AdminReports() {
  const [days, setDays] = usePeriod();
  const { data, problem, reload } = useLoad([`/admin/reports${days && `?days=${days}`}`]);

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Reports</h1>
          <p className="admin-page-sub">
            {days ? `Tickets raised in the last ${days} days, across all companies` : 'All tickets, across all companies'}
          </p>
        </div>
        <ExportButtons days={days || undefined} />
      </div>
      <PeriodButtons days={days} onChange={setDays} />
      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading reports...</div>}
      {data && <Report report={data[0]} days={days} />}
    </div>
  );
}
