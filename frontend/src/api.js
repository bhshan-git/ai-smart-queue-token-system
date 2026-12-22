// api.js
// Small helper around fetch() for talking to the backend.
// Backend base URL: http://localhost:5000/api
// JWT is stored in localStorage under the key "token" and sent as
// Authorization: Bearer <token> on every request (if present).

const BASE_URL = 'http://localhost:5000/api';

// Friendly message shown when the backend is not reachable at all
// (server down, wrong port, no network, etc.)
export const API_DOWN_MESSAGE =
  'Cannot reach the server. Please make sure the backend is running at http://localhost:5000 and try again.';

function getToken() {
  return localStorage.getItem('token');
}

// Core request helper. Throws an Error with a readable message on failure,
// so components can simply show error.message in the UI.
async function request(path, options = {}) {
  const token = getToken();

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
      ...options,
    });
  } catch (err) {
    // fetch() itself failed -> backend is most likely down
    throw new Error(API_DOWN_MESSAGE);
  }

  // Try to parse JSON; some endpoints may return an empty body
  let data = null;
  try {
    data = await response.json();
  } catch (err) {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data && (data.message || data.error)) ||
      `Request failed (${response.status}). Please try again.`;
    throw new Error(message);
  }

  return data;
}

// ---------- Auth ----------

// POST /auth/register { name, email, password, role } -> { token, user }
export function register(payload) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// POST /auth/login { email, password } -> { token, user }
export function login(payload) {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- Centres ----------

// GET /centres -> [{ id, name, type, address, counters, nowServing,
//                    queueLength, avgWaitMinutes, services: [...] }]
export function getCentres() {
  return request('/centres');
}

// ---------- Tokens (citizen) ----------

// POST /tokens { centreId, serviceId } -> token object
export function bookToken(payload) {
  return request('/tokens', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// GET /tokens/my -> [token objects]
export function getMyTokens() {
  return request('/tokens/my');
}

// GET /tokens/board -> [{ centreId, centreName, nowServing, nextTokens, queueLength }]
export function getBoard() {
  return request('/tokens/board');
}

// ---------- Tokens (admin / counter) ----------

// POST /tokens/call-next { centreId } (admin) -> { calledToken }
export function callNext(centreId) {
  return request('/tokens/call-next', {
    method: 'POST',
    body: JSON.stringify({ centreId }),
  });
}

// POST /tokens/:id/served (admin)
export function markServed(tokenId) {
  return request(`/tokens/${tokenId}/served`, { method: 'POST' });
}

// POST /tokens/:id/no-show (admin)
export function markNoShow(tokenId) {
  return request(`/tokens/${tokenId}/no-show`, { method: 'POST' });
}

// ---------- Session helpers ----------

export function saveSession(token, user) {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}

export function loadUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

export function isLoggedIn() {
  return Boolean(getToken());
}
