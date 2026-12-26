import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import useGoBack from '../../hooks/useGoBack';
import useLoad from '../../hooks/useLoad';
import RoleBadge from '../../components/ui/RoleBadge';
import { BackButton, TicketDetailsList, TicketProblem } from '../../components/ui/TicketPageParts';
import { deleteUser, isProtected } from '../../services/adminDeleteService';
import { formatDate } from '../../utils/ticketText';

export default function AdminUserDetail() {
  const navigate = useNavigate();
  const { id } = useParams();
  const goBack = useGoBack('/admin/users');
  const { data, problem, reload } = useLoad([`/admin/users/${id}`], 'This user does not exist or was deleted.');
  const [user] = data || [];

  const handleDelete = async () => {
    if (await deleteUser(user)) goBack();
  };

  return (
    <div className="admin-page form-page">
      <BackButton onClick={goBack}>Back</BackButton>
      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !user && <div className="ticket-list-message">Loading user...</div>}
      {user && (
        <>
          <div className="admin-page-header">
            <h1 className="admin-page-title">{user.Name}</h1>
            <div className="page-actions">
              <button type="button" className="ui-btn" onClick={() => navigate(`/admin/users/${id}/edit`)}>Edit</button>
              {!isProtected([user]) && (
                <button type="button" className="ui-btn ui-btn-danger" onClick={handleDelete}>Delete</button>
              )}
            </div>
          </div>
          <div className="ticket-card detail-card">
            <TicketDetailsList items={[
              ['Email', user.Email],
              ['Role', <RoleBadge role={user.Role} />],
              ['Company', user.CompanyName],
              ['Created', formatDate(user.CreatedAt, true)],
            ]} />
          </div>
        </>
      )}
    </div>
  );
}
