// Login.jsx
// Login + Register form. Admin role at registration is demo-mode only;
// the backend rejects it when a real database is configured (see
// docs/SECURITY_AUDIT.md).
// On success the backend sets an HttpOnly session cookie; we save only
// the user profile locally and tell App.jsx via onAuth().

import { useState } from 'react';
import { login, register, saveSession } from '../api';

export default function Login({ onAuth }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('citizen');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const data =
        mode === 'register'
          ? await register({ name, email, password, role })
          : await login({ email, password });

      // Expected response: { user } (+ HttpOnly session cookie)
      if (!data || !data.user) {
        throw new Error('Unexpected response from server. Please try again.');
      }

      saveSession(data.user || { name, email, role });
      onAuth(data.user || { name, email, role });
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="hero">
        <h2>Skip the line, not your turn.</h2>
        <p>
          Book a token online for ration shops and government offices,
          see your live queue position and AI-predicted waiting time,
          and reach the counter exactly when your turn comes.
        </p>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div className="auth-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Register
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <label htmlFor="name">Full name</label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bhushan Mahavir Niprul"
                required
              />

              <label htmlFor="role">I am a</label>
              <select
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="citizen">Citizen</option>
                <option value="admin">Counter / Admin</option>
              </select>
              {role === 'admin' && (
                <p className="muted small">
                  Admin registration works only in demo mode. In a real
                  deployment, admin accounts are created by the operator.
                </p>
              )}
            </>
          )}

          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            required
          />

          <button className="btn" type="submit" disabled={loading}>
            {loading
              ? 'Please wait...'
              : mode === 'register'
                ? 'Create account'
                : 'Login'}
          </button>
        </form>

        <p className="muted small" style={{ marginTop: 16, textAlign: 'center' }}>
          {mode === 'login'
            ? 'New here? Switch to Register to create an account.'
            : 'Already have an account? Switch to Login.'}
        </p>
      </div>
    </div>
  );
}
