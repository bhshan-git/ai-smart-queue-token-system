// App.jsx
// Root component with simple state-based routing (no react-router needed).
// Views: 'login' | 'dashboard' | 'board' | 'admin'
// The admin view is only visible when the logged-in user has role "admin".

import { useState } from 'react';
import Login from './components/Login';
import CitizenDashboard from './components/CitizenDashboard';
import QueueBoard from './components/QueueBoard';
import AdminPanel from './components/AdminPanel';
import { clearSession, isLoggedIn, loadUser } from './api';

export default function App() {
  const [user, setUser] = useState(() => (isLoggedIn() ? loadUser() : null));
  const [view, setView] = useState(() => (isLoggedIn() ? 'dashboard' : 'login'));

  const isAdmin = user?.role === 'admin';

  function handleAuth(loggedInUser) {
    setUser(loggedInUser);
    // Admins land on the counter panel, citizens on their dashboard
    setView(loggedInUser?.role === 'admin' ? 'admin' : 'dashboard');
  }

  async function handleLogout() {
    await clearSession(); // revokes the session on the server too
    setUser(null);
    setView('login');
  }

  return (
    <div className="app-shell">
      {/* ---------- Top bar ---------- */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">Q</div>
          <div>
            <h1>AI Smart Queue &amp; Token System</h1>
            <p>For Ration Shops &amp; Government Offices</p>
          </div>
        </div>

        {user && (
          <nav className="nav">
            <button
              type="button"
              className={`nav-btn ${view === 'dashboard' ? 'active' : ''}`}
              onClick={() => setView('dashboard')}
            >
              My Dashboard
            </button>
            <button
              type="button"
              className={`nav-btn ${view === 'board' ? 'active' : ''}`}
              onClick={() => setView('board')}
            >
              Live Queue Board
            </button>
            {isAdmin && (
              <button
                type="button"
                className={`nav-btn ${view === 'admin' ? 'active' : ''}`}
                onClick={() => setView('admin')}
              >
                Counter Panel
              </button>
            )}
            <span className="user-chip">
              <strong>{user.name || user.email}</strong>
              {user.role ? ` (${user.role})` : ''}
            </span>
            <button type="button" className="nav-btn" onClick={handleLogout}>
              Logout
            </button>
          </nav>
        )}
      </header>

      {/* ---------- Current view ---------- */}
      <main>
        {!user || view === 'login' ? (
          <Login onAuth={handleAuth} />
        ) : view === 'board' ? (
          <QueueBoard />
        ) : view === 'admin' && isAdmin ? (
          <AdminPanel />
        ) : (
          <CitizenDashboard />
        )}
      </main>

      <footer className="footer">
        AI Smart Queue and Token System for Ration Shops and Government Offices
        <br />
        Bhushan Mahavir Niprul • Third-Year B.Tech, AI &amp; DS • Yashoda Technical Campus, Satara
      </footer>
    </div>
  );
}
