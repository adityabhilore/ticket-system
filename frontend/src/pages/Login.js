import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import useForm from '../hooks/useForm';
import AuthTicket, { PasswordField } from '../components/AuthTicket';
import Field from '../components/ui/Field';
import { EMAIL } from '../utils/validation';

const HOME = { Admin: '/admin', Client: '/client' }; // Manager and Engineer share the dashboard
const TEAR_MS = 550; // as long as the animation in auth.css

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [torn, setTorn] = useState(false);

  const { field, failure, saving, formProps } = useForm({
    initial: { email: '', password: '' },
    getErrors: ({ email, password }) => ({
      ...(!EMAIL.test(email.trim()) && { email: 'Please write a valid email address.' }),
      ...(!password && { password: 'Please write your password.' }),
    }),
    save: async ({ email, password }) => {
      const user = await login(email.trim(), password);
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setTorn(true);
        await new Promise((resolve) => setTimeout(resolve, TEAR_MS));
      }
      navigate(HOME[user.role] || '/dashboard');
    },
    failText: 'Could not reach TicketDesk. Please try again in a moment.',
  });

  return (
    <AuthTicket title="Sign in" sub="Use the email and password of your account" torn={torn}>
      <form className="auth-form" {...formProps}>
        <Field label="Email" type="email" autoComplete="email" autoFocus {...field('email')} />
        <PasswordField label="Password" autoComplete="current-password" {...field('password')} />
        {failure && <p className="auth-failure" role="alert">{failure}</p>}
        <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
          {saving ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
      <p className="auth-foot">
        <Link className="auth-link" to="/forgot-password">Forgot your password?</Link>
        <span>No account yet? Ask your administrator.</span>
      </p>
    </AuthTicket>
  );
};

export default Login;
