import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useForm from '../hooks/useForm';
import AuthTicket, { PasswordField } from '../components/AuthTicket';
import authService from '../services/authService';

const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [done, setDone] = useState('');

  const { field, failure, saving, formProps } = useForm({
    initial: { password: '', confirm: '' },
    getErrors: ({ password, confirm }) => ({
      ...(password.length < 6 && { password: 'Please use at least 6 characters.' }),
      ...(password !== confirm && { confirm: 'The two passwords are not the same.' }),
    }),
    save: async ({ password }) => setDone((await authService.resetPassword(token, password)).message),
    failText: 'Could not save the new password. Please try again in a moment.',
  });

  return (
    <AuthTicket title="Set a new password" sub="Use at least 6 characters">
      {done && <p className="auth-done" role="status">{done}</p>}
      {!done && !token && (
        <p className="auth-failure" role="alert">
          This link is not complete. Open the link from your email again, or{' '}
          <Link className="auth-link" to="/forgot-password">ask for a new one</Link>.
        </p>
      )}
      {!done && token && (
        <form className="auth-form" {...formProps}>
          <PasswordField label="New password" autoComplete="new-password" autoFocus {...field('password')} />
          <PasswordField label="New password again" autoComplete="new-password" {...field('confirm')} />
          {failure && <p className="auth-failure" role="alert">{failure}</p>}
          <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save new password'}
          </button>
        </form>
      )}
      <p className="auth-foot">
        <Link className="auth-link" to="/login">{done ? 'Sign in' : 'Back to sign in'}</Link>
      </p>
    </AuthTicket>
  );
};

export default ResetPassword;
