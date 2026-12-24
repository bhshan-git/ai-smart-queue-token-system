// api.js
// Small helper around fetch() for talking to the backend.
// Backend base URL: http://localhost:5000/api
// The JWT session lives in an HttpOnly cookie set by the backend, so
// page JavaScript can never read it (XSS cannot steal the session).
// fetch() sends it automatically with credentials: 'include'. Only the
// non-sensitive user profile is kept in localStorage for display.

const BASE_URL = 'http://localhost:5000/api';

// Friendly message shown when the backend is not reachable at all
// (server down, wrong port, no network, etc.)
export const API_DOWN_MESSAGE =
  'Cannot reach the server. Please make sure the backend is running at http://localhost:5000 and try again.';

// Core request helper. Throws an Error with a readable message on failure,
// so components can simply show error.message in the UI.
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      // Send/receive the HttpOnly session cookie (cross-origin :5173->:5000).
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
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

// POST /auth/register { name, email, password, role } -> { user } + session cookie
export function register(payload) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// POST /auth/login { email, password } -> { user } + session cookie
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

// GET /centres/:id/forecast (public, no auth) ->
// { centre: { id, name }, date,
//   forecast: [{ hour, label, crowdLevel, expectedQueue,
//                predictedWaitMinutes }],   // 13 entries, hours 8..20
//   bestTime: { hour, label, predictedWaitMinutes, windowLabel },
//   currentHour: { hour, label, crowdLevel, expectedQueue,
//                  predictedWaitMinutes } }
export function getCentreForecast(centreId) {
  return request(`/centres/${encodeURIComponent(centreId)}/forecast`);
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

// Only the display profile is stored locally — never the session token.
export function saveSession(user) {
  localStorage.setItem('user', JSON.stringify(user));
}

// POST /auth/logout -> revokes the session server-side and clears the cookie.
export function logout() {
  return request('/auth/logout', { method: 'POST' });
}

export function loadUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

export async function clearSession() {
  try {
    await logout(); // server-side revocation; ignore failures (offline etc.)
  } catch (err) {
    // Session cookie may already be gone — local cleanup still happens.
  }
  localStorage.removeItem('user');
  localStorage.removeItem('token'); // legacy key from older versions
}

export function isLoggedIn() {
  return Boolean(loadUser());
}
