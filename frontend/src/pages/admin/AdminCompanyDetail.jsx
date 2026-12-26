import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import useGoBack from '../../hooks/useGoBack';
import useLoad from '../../hooks/useLoad';
import { BackButton, TicketDetailsList, TicketProblem } from '../../components/ui/TicketPageParts';
import { deleteCompany, isProtected } from '../../services/adminDeleteService';
import { formatDate } from '../../utils/ticketText';

export default function AdminCompanyDetail() {
  const navigate = useNavigate();
  const { id } = useParams();
  const goBack = useGoBack('/admin/companies');
  const { data, problem, reload } = useLoad(
    [`/companies/${id}`, '/admin/users'],
    'This company does not exist or was deleted.'
  );
  const [company, allUsers] = data || [];
  const users = company ? allUsers.filter((user) => user.CompanyID === company.CompanyID) : [];

  const handleDelete = async () => {
    if (await deleteCompany(company, users)) goBack();
  };

  return (
    <div className="admin-page form-page">
      <BackButton onClick={goBack}>Back</BackButton>
      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !company && <div className="ticket-list-message">Loading company...</div>}
      {company && (
        <>
          <div className="admin-page-header">
            <h1 className="admin-page-title">{company.Name}</h1>
            <div className="page-actions">
              <button type="button" className="ui-btn" onClick={() => navigate(`/admin/companies/${id}/edit`)}>Edit</button>
              {!isProtected(users) && (
                <button type="button" className="ui-btn ui-btn-danger" onClick={handleDelete}>Delete</button>
              )}
            </div>
          </div>
          <div className="ticket-card detail-card">
            <TicketDetailsList items={[
              ['Email', company.Email],
              ['Users', String(users.length)],
              ['Created', company.CreatedAt && formatDate(company.CreatedAt, true)],
            ]} />
            <div className="page-actions">
              <button type="button" className="row-action" onClick={() => navigate(`/admin/users?company=${id}`)}>See its users</button>
              <button type="button" className="row-action" onClick={() => navigate(`/admin/tickets?company=${id}`)}>See its tickets</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
