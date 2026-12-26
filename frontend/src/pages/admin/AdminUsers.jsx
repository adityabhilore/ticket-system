import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAddressFilters from '../../hooks/useAddressFilters';
import useLoad from '../../hooks/useLoad';
import RoleBadge from '../../components/ui/RoleBadge';
import { TicketProblem } from '../../components/ui/TicketPageParts';
import { deleteUser, isProtected } from '../../services/adminDeleteService';
import { formatDate } from '../../utils/ticketText';
import { ROLES } from './AdminUserForm';

export default function AdminUsers() {
  const navigate = useNavigate();
  const { data, problem, reload } = useLoad(['/admin/users', '/admin/companies']);
  const { filters, setFilters, clearFilters, isFiltered } = useAddressFilters(['search', 'role', 'company']);
  const [deleting, setDeleting] = useState(null);
  const [users, companies] = data || [[], []];

  const search = filters.search.trim().toLowerCase();
  const shown = users.filter((user) =>
    `${user.Name} ${user.Email}`.toLowerCase().includes(search)
    && (!filters.role || user.Role === filters.role)
    && (!filters.company || String(user.CompanyID) === filters.company));

  const handleDelete = async (user) => {
    setDeleting(user.UserID);
    if (await deleteUser(user)) await reload();
    setDeleting(null);
  };

  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">Users</h1>
          <p className="admin-page-sub">{data ? `Showing ${shown.length} of ${users.length} users` : 'Everyone who can sign in'}</p>
        </div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/admin/users/new')}>
          Create user
        </button>
      </div>

      <div className="ticket-filters list-filters" role="search">
        <input type="search" className="ui-input" aria-label="Search users" placeholder="Search by name or email"
          value={filters.search} onChange={(e) => setFilters({ search: e.target.value })} />
        <select className={`ui-input ticket-filter${filters.role ? ' is-active' : ''}`} aria-label="Role"
          value={filters.role} onChange={(e) => setFilters({ role: e.target.value })}>
          <option value="">All roles</option>
          {ROLES.map(({ name }) => <option key={name}>{name}</option>)}
        </select>
        <select className={`ui-input ticket-filter${filters.company ? ' is-active' : ''}`} aria-label="Company"
          value={filters.company} onChange={(e) => setFilters({ company: e.target.value })}>
          <option value="">All companies</option>
          {companies.map(({ CompanyID, Name }) => <option key={CompanyID} value={CompanyID}>{Name}</option>)}
        </select>
        {isFiltered && <button type="button" className="row-action" onClick={clearFilters}>Clear filters</button>}
      </div>

      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading users...</div>}
      {data && shown.length === 0 && (
        <div className="ticket-list-message">{isFiltered ? 'No users match your search' : 'No users yet'}</div>
      )}

      {shown.length > 0 && (
        <div className="admin-table-container">
          <table className="ticket-table ticket-table-stack list-table">
            <thead>
              <tr>
                <th>User</th><th>Role</th><th>Company</th><th>Created</th>
                <th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((user) => {
                const open = () => navigate(`/admin/users/${user.UserID}`);
                return (
                  <tr key={user.UserID} onClick={open}>
                    <td className="ticket-cell">
                      <button type="button" className="ticket-title" onClick={(e) => { e.stopPropagation(); open(); }}>
                        {user.Name}
                      </button>
                      <div className="ticket-meta">{user.Email}</div>
                    </td>
                    <td><RoleBadge role={user.Role} /></td>
                    <td>{user.CompanyName}</td>
                    <td className="nowrap list-date">{formatDate(user.CreatedAt)}</td>
                    <td className="list-actions" onClick={(e) => e.stopPropagation()}>
                      {isProtected([user]) ? <span className="ticket-meta">Protected</span> : (
                        <div className="row-actions">
                          <button type="button" className="row-action" aria-label={`Edit ${user.Name}`}
                            onClick={() => navigate(`/admin/users/${user.UserID}/edit`)}>
                            Edit
                          </button>
                          <button type="button" className="row-action row-action-danger" aria-label={`Delete ${user.Name}`}
                            disabled={deleting === user.UserID} onClick={() => handleDelete(user)}>
                            Delete
                          </button>
                        </div>
                      )}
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
