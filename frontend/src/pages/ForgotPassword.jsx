import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import useForm from '../hooks/useForm';
import AuthTicket from '../components/AuthTicket';
import Field from '../components/ui/Field';
import authService from '../services/authService';
import { EMAIL } from '../utils/validation';

const ForgotPassword = () => {
  const [sent, setSent] = useState('');

  const { field, failure, saving, formProps } = useForm({
    initial: { email: '' },
    getErrors: ({ email }) => (EMAIL.test(email.trim()) ? {} : { email: 'Please write a valid email address.' }),
    save: async ({ email }) => setSent((await authService.forgotPassword(email.trim())).message),
    failText: 'Could not send the link. Please try again in a moment.',
  });

  return (
    <AuthTicket title="Forgot your password?" sub="We send you a link to choose a new one">
      {sent ? <p className="auth-done" role="status">{sent}</p> : (
        <form className="auth-form" {...formProps}>
          <Field label="Email" type="email" autoComplete="email" autoFocus {...field('email')} />
          {failure && <p className="auth-failure" role="alert">{failure}</p>}
          <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
            {saving ? 'Sending...' : 'Send the link'}
          </button>
        </form>
      )}
      <p className="auth-foot"><Link className="auth-link" to="/login">Back to sign in</Link></p>
    </AuthTicket>
  );
};

export default ForgotPassword;
