import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import useForm from '../../hooks/useForm';
import useGoBack from '../../hooks/useGoBack';
import useLoad from '../../hooks/useLoad';
import Field from '../../components/ui/Field';
import { notify } from '../../components/ui/Feedback';
import { BackButton, TicketProblem } from '../../components/ui/TicketPageParts';

export const ROLES = [
  { name: 'Client', text: 'Raises tickets for their company' },
  { name: 'Engineer', text: 'Works on the tickets assigned to them' },
  { name: 'Manager', text: 'Assigns tickets and follows the team' },
  { name: 'Admin', text: 'Manages users, companies and settings' },
];

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Creates a user, or edits the one in the address. */
export default function AdminUserForm() {
  const { id } = useParams();
  const goBack = useGoBack('/admin/users');
  const { data, problem, reload } = useLoad(
    ['/admin/companies', ...(id ? [`/admin/users/${id}`] : [])],
    'This user does not exist or was deleted.'
  );

  return (
    <div className="admin-page form-page">
      <BackButton onClick={goBack}>Back</BackButton>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">{id ? 'Edit user' : 'Create user'}</h1>
          <p className="admin-page-sub">
            {id ? 'Change their details, role or company' : 'They sign in with this email and password'}
          </p>
        </div>
      </div>
      {problem && <TicketProblem problem={problem} onRetry={reload} />}
      {!problem && !data && <div className="ticket-list-message">Loading...</div>}
      {data && <UserForm key={id} companies={data[0]} user={data[1]} goBack={goBack} />}
    </div>
  );
}

function UserForm({ companies, user, goBack }) {
  const navigate = useNavigate();

  const { form, update, field, failure, saving, formProps } = useForm({
    initial: {
      name: user?.Name || '',
      email: user?.Email || '',
      password: '',
      role: user?.Role || 'Engineer',
      companyId: String(user?.CompanyID || ''),
    },
    getErrors: ({ name, email, password, companyId }) => ({
      ...(!name.trim() && { name: 'Please write a name.' }),
      ...(!EMAIL.test(email.trim()) && { email: 'Please write a valid email address.' }),
      ...(!user && (password.length < 6 || !password.trim()) && { password: 'Please use at least 6 characters.' }),
      ...(!companyId && { companyId: 'Please choose a company.' }),
    }),
    save: async ({ password, ...rest }) => {
      const details = { ...rest, name: rest.name.trim(), email: rest.email.trim() };
      if (user) {
        await api.put(`/admin/users/${user.UserID}`, details);
        notify.success('Changes saved');
        goBack();
      } else {
        await api.post('/admin/users/create', { ...details, password });
        notify.success(`${details.name} can now sign in`);
        navigate('/admin/users', { replace: true });
      }
    },
  });

  return (
    <form className="ticket-card ticket-form" {...formProps}>
      <div className="ticket-form-row">
        <Field label="Full name" maxLength={255} autoComplete="off" {...field('name')} />
        <Field label="Email" type="email" maxLength={255} autoComplete="off" {...field('email')} />
      </div>
      <div className="ticket-form-row">
        {!user && (
          <Field label="Password (at least 6 characters)" type="password" autoComplete="new-password" {...field('password')} />
        )}
        <Field label="Company" {...field('companyId')}>
          <option value="">Choose a company</option>
          {companies.map(({ CompanyID, Name }) => <option key={CompanyID} value={CompanyID}>{Name}</option>)}
        </Field>
      </div>
      <fieldset className="ticket-priorities" disabled={saving}>
        <legend className="field-label">Role</legend>
        {ROLES.map(({ name, text }) => (
          <label key={name} className={form.role === name ? 'is-selected' : ''}>
            <input type="radio" name="role" value={name} checked={form.role === name}
              onChange={() => update({ role: name })} />
            <span>{name}<span className="ticket-priority-text">{text}</span></span>
          </label>
        ))}
      </fieldset>
      {failure && <p className="field-error" role="alert">{failure}</p>}
      <div className="ticket-form-actions">
        <button type="button" className="ui-btn" disabled={saving} onClick={goBack}>Cancel</button>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
          {saving ? 'Saving...' : user ? 'Save changes' : 'Create user'}
        </button>
      </div>
    </form>
  );
}
