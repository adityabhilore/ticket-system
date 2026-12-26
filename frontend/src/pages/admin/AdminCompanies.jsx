import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAddressFilters from '../../hooks/useAddressFilters';
import useLoad from '../../hooks/useLoad';
import StatStrip from '../../components/ui/StatStrip';
import { TicketProblem } from '../../components/ui/TicketPageParts';
import { deleteCompany, isProtected } from '../../services/adminDeleteService';
import { formatDate } from '../../utils/ticketText';

const NONE = [[], [], []];

export default function AdminCompanies() {
  const navigate = useNavigate();
  const { data, problem, reload } = useLoad(['/admin/companies', '/admin/users', '/admin/tickets']);
  const { filters, setFilters, clearFilters, isFiltered } = useAddressFilters(['search']);
  const [deleting, setDeleting] = useState(null);
  const [allCompanies, users, tickets] = data || NONE;

  const companies = allCompanies.map((company) => ({
    ...company,
    users: users.filter((user) => user.CompanyID === company.CompanyID),
    ticketCount: tickets.filter((ticket) => ticket.CompanyID === company.CompanyID).length,
  }));
  const search = filters.search.trim().toLowerCase();
  const shown = companies.filter((company) =>
    `#${company.CompanyID} ${company.Name} ${company.Email} ${formatDate(company.CreatedAt)}`.toLowerCase().includes(search));
  const busiest = companies.reduce((most, company) => (company.ticketCount > (most?.ticketCount || 0) ? company : most), null);

  const handleDelete = async (company) => {
    setDeleting(company.CompanyID);
    if (await deleteCompany(company, company.users)) await reload();
    setDeleting(null);
  };

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Companies</h1>
          <p className="admin-page-sub">
            {data ? `Showing ${shown.length} of ${companies.length} companies` : 'Everyone you support'}
          </p>
        </div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/admin/companies/new')}>
          Register company
        </button>
      </div>

      {data && (
        <StatStrip
          items={[
            { label: 'Companies', tone: 'teal', value: companies.length },
            { label: 'Client users', tone: 'blue', value: users.filter((user) => user.Role === 'Client').length },
            { label: 'Most tickets', tone: 'violet', value: busiest?.ticketCount || 0, hint: busiest?.Name },
          ]}
        />
      )}

      <div className="ticket-filters list-filters" role="search">
        <input type="search" className="ui-input" aria-label="Search companies" placeholder="Search by name, email or number"
          value={filters.search} onChange={(e) => setFilters({ search: e.target.value })} />
        {isFiltered && <button type="button" className="row-action" onClick={clearFilters}>Clear search</button>}
      </div>

      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading companies...</div>}
      {data && shown.length === 0 && (
        <div className="ticket-list-message">{isFiltered ? 'No companies match your search' : 'No companies yet'}</div>
      )}

      {shown.length > 0 && (
        <div className="admin-table-container">
          <table className="ticket-table ticket-table-stack list-table">
            <thead>
              <tr>
                <th>ID</th><th>Company</th><th>Users</th><th>Tickets</th><th>Created</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((company) => {
                const open = () => navigate(`/admin/companies/${company.CompanyID}`);
                return (
                  <tr key={company.CompanyID} onClick={open}>
                    <td className="ticket-id">#{company.CompanyID}</td>
                    <td className="ticket-cell">
                      <button type="button" className="ticket-title" onClick={(e) => { e.stopPropagation(); open(); }}>
                        {company.Name}
                      </button>
                      <div className="ticket-meta">{company.Email}</div>
                    </td>
                    <td data-label="users">{company.users.length}</td>
                    <td data-label="tickets">{company.ticketCount}</td>
                    <td className="nowrap list-date">{formatDate(company.CreatedAt)}</td>
                    <td className="list-actions" onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        <button type="button" className="row-action" aria-label={`Edit ${company.Name}`}
                          onClick={() => navigate(`/admin/companies/${company.CompanyID}/edit`)}>
                          Edit
                        </button>
                        <button type="button" className="row-action row-action-danger" aria-label={`Delete ${company.Name}`}
                          title={isProtected(company.users) ? 'An Admin belongs to this company' : undefined}
                          disabled={deleting === company.CompanyID || isProtected(company.users)}
                          onClick={() => handleDelete(company)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
