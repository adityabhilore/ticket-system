import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import reportService from '../../services/reportService';
import { showError } from '../../utils/helpers';
import StatStrip from '../../components/ui/StatStrip';
import ExportButtons from '../../components/ui/ExportButtons';
import { StatusBadge, PriorityLabel } from '../../components/ui/TicketLabels';
import '../../styles/main.css';

const num = (value) => Number(value || 0);
const sum = (rows, key) => rows.reduce((total, row) => total + num(row[key]), 0);
const percent = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');
const asList = (value) => (Array.isArray(value) ? value : []);

const Reports = () => {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState([]);
  const [engineers, setEngineers] = useState([]);
  const [recentTickets, setRecentTickets] = useState([]);
  const [sla, setSla] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      reportService.getDashboard(),
      reportService.getEngineerStats(),
      reportService.getRecentTickets(),
      reportService.getSLAReport(),
    ])
      .then(([companyRows, engineerRows, recent, slaReport]) => {
        setCompanies(asList(companyRows));
        setEngineers(asList(engineerRows));
        setRecentTickets(asList(recent));
        setSla(slaReport);
      })
      .catch((err) => setError(showError(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="spinner">Loading reports...</div>;
  }

  const total = sum(companies, 'TotalTickets');
  const open = sum(companies, 'OpenTickets');
  const overdue = sum(companies, 'OverdueTickets');
  const finished = total - open;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Reports</h1>
          <p className="page-welcome">Tickets across all companies and engineers</p>
        </div>
        <ExportButtons />
      </div>

      <div className="page-content-wrapper">
        {error ? (
          <div className="alert alert-danger">{error}</div>
        ) : (
          <>
            <StatStrip
              items={[
                { label: 'Total tickets', tone: 'indigo', value: total, to: '/tickets' },
                { label: 'Resolved or closed', tone: 'green', value: finished, hint: `${percent(finished, total)} of all tickets` },
                { label: 'Overdue', value: overdue, hint: `${percent(overdue, total)} of all tickets`, alert: true, to: '/overdue' },
                {
                  label: 'Finished on time', tone: 'teal',
                  value: percent(num(sla?.CompletedOnTime), num(sla?.CompletedTickets)),
                  hint: `${num(sla?.CompletedOnTime)} of ${num(sla?.CompletedTickets)} finished tickets`,
                },
              ]}
            />

            <div className="card">
              <h2 className="card-title">Companies with the most tickets</h2>
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Total</th>
                    <th>Finished</th>
                    <th>Still open</th>
                    <th>Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.slice(0, 5).map((company) => (
                    <tr key={company.CompanyID}>
                      <td>{company.Name}</td>
                      <td>{num(company.TotalTickets)}</td>
                      <td>{num(company.TotalTickets) - num(company.OpenTickets)}</td>
                      <td>{num(company.OpenTickets)}</td>
                      <td className={num(company.OverdueTickets) > 0 ? 'is-alert' : undefined}>
                        {num(company.OverdueTickets)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {companies.length === 0 && <p className="report-empty">No companies yet.</p>}
            </div>

            <div className="card">
              <h2 className="card-title">Engineers</h2>
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Engineer</th>
                    <th>Assigned</th>
                    <th>Finished</th>
                    <th>Share finished</th>
                  </tr>
                </thead>
                <tbody>
                  {engineers.map((engineer) => (
                    <tr key={engineer.UserID}>
                      <td>{engineer.Name}</td>
                      <td>{num(engineer.assigned)}</td>
                      <td>{num(engineer.resolved)}</td>
                      <td>{percent(num(engineer.resolved), num(engineer.assigned))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {engineers.length === 0 && <p className="report-empty">No engineers yet.</p>}
            </div>

            <div className="card">
              <h2 className="card-title">Newest tickets</h2>
              <table className="ticket-table ticket-table-stack">
                <tbody>
                  {recentTickets.map((ticket) => (
                    <tr key={ticket.TicketID} onClick={() => navigate(`/tickets/${ticket.TicketID}`)}>
                      <td className="ticket-id">#{ticket.TicketID}</td>
                      <td className="ticket-cell">
                        <button type="button" className="ticket-title">{ticket.Title}</button>
                        <div className="ticket-meta">
                          {ticket.CompanyName}, {new Date(ticket.CreatedAt).toLocaleDateString('en-IN', {
                            day: 'numeric', month: 'short', year: 'numeric' })}
                        </div>
                      </td>
                      <td><PriorityLabel priority={ticket.PriorityName} /></td>
                      <td><StatusBadge status={ticket.StatusName} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recentTickets.length === 0 && <p className="report-empty">No tickets yet.</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Reports;
