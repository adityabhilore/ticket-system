import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../services/api';
import useForm from '../../hooks/useForm';
import useGoBack from '../../hooks/useGoBack';
import useLoad from '../../hooks/useLoad';
import Field from '../../components/ui/Field';
import { notify } from '../../components/ui/Feedback';
import { BackButton, TicketProblem } from '../../components/ui/TicketPageParts';
import { EMAIL } from '../../utils/validation';

/** Edits the company in the address. */
export function AdminEditCompany() {
  const { id } = useParams();
  const { data, problem, reload } = useLoad([`/companies/${id}`], 'This company does not exist or was deleted.');
  return (
    <CompanyPage title="Edit company" sub="Change the name or email">
      {(goBack) => (
        <>
          {problem && <TicketProblem problem={problem} onRetry={reload} />}
          {!problem && !data && <div className="ticket-list-message">Loading...</div>}
          {data && <CompanyForm key={id} company={data[0]} goBack={goBack} />}
        </>
      )}
    </CompanyPage>
  );
}

export function AdminCreateCompany() {
  return (
    <CompanyPage title="Register company" sub="Add a company that you support">
      {(goBack) => (
        <>
          <CompanyForm goBack={goBack} />
          <aside className="ticket-card">
            <h2>What to do next</h2>
            <ol className="ticket-next">
              <li>Create a user with the role Client and choose this company.</li>
              <li>The client can then sign in and raise tickets.</li>
            </ol>
          </aside>
        </>
      )}
    </CompanyPage>
  );
}

function CompanyPage({ title, sub, children }) {
  const goBack = useGoBack('/admin/companies');
  return (
    <div className="admin-page form-page">
      <BackButton onClick={goBack}>Back</BackButton>
      <div className="admin-page-header">
        <div>
          <h1 className="admin-page-title">{title}</h1>
          <p className="admin-page-sub">{sub}</p>
        </div>
      </div>
      {children(goBack)}
    </div>
  );
}

function CompanyForm({ company, goBack }) {
  const navigate = useNavigate();
  const { field, failure, saving, formProps } = useForm({
    initial: { name: company?.Name || '', email: company?.Email || '' },
    getErrors: ({ name, email }) => ({
      ...(!name.trim() && { name: 'Please write the company name.' }),
      ...(!EMAIL.test(email.trim()) && { email: 'Please write a valid email address.' }),
    }),
    save: async ({ name, email }) => {
      const details = { name: name.trim(), email: email.trim() };
      if (company) {
        await api.put(`/companies/${company.CompanyID}`, details);
        notify.success('Changes saved');
        goBack();
      } else {
        await api.post('/companies', details);
        notify.success(`${details.name} was registered`);
        navigate('/admin/companies', { replace: true });
      }
    },
  });

  return (
    <form className="ticket-card ticket-form" {...formProps}>
      <Field label="Company name" maxLength={255} autoComplete="off" {...field('name')} />
      <Field label="Company email" type="email" maxLength={255} autoComplete="off" {...field('email')} />
      {failure && <p className="field-error" role="alert">{failure}</p>}
      <div className="ticket-form-actions">
        <button type="button" className="ui-btn" disabled={saving} onClick={goBack}>Cancel</button>
        <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
          {saving ? 'Saving...' : company ? 'Save changes' : 'Register company'}
        </button>
      </div>
    </form>
  );
}
