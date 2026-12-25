import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import authService from '../services/authService';
import '../styles/main.css';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('Please enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.forgotPassword(email);
      setMessage(
        res?.message ||
          'If an account exists for that email, a password reset link has been sent.'
      );
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo-wrap">
          <div className="login-logo-badge">TD</div>
          <h1 className="login-title">Forgot password?</h1>
          <p className="login-subtitle">
            Enter your email and we'll send you a reset link
          </p>
        </div>

        {error && <div className="login-error">{error}</div>}

        {message ? (
          <div
            className="login-error"
            style={{ background: '#DCFCE7', color: '#166534', borderColor: '#86EFAC' }}
          >
            {message}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            <div>
              <label className="form-label">Email Address</label>
              <input
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                disabled={loading}
                autoComplete="email"
              />
            </div>

            <button type="submit" className="login-btn" disabled={loading}>
              {loading ? (
                <>
                  <span className="login-spinner"></span>
                  Sending...
                </>
              ) : (
                'Send Reset Link'
              )}
            </button>
          </form>
        )}

        <div className="login-footer" style={{ marginTop: 16 }}>
          <Link to="/login" style={{ color: '#2563EB', textDecoration: 'none' }}>
            ← Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
