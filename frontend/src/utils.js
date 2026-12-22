// utils.js - small shared formatting helpers used by the components.

// Turn a backend status value into a readable label.
// Handles a few possible spellings so the UI stays friendly
// even if the backend naming changes slightly.
export function statusLabel(status) {
  if (!status) return 'Unknown';
  const key = String(status).toLowerCase().replace(/_/g, '-');

  const labels = {
    waiting: 'Waiting',
    near: 'Near Turn',
    'near-turn': 'Near Turn',
    serving: 'Now Serving',
    'now-serving': 'Now Serving',
    called: 'Now Serving',
    served: 'Served',
    completed: 'Served',
    'no-show': 'No Show',
    cancelled: 'Cancelled',
  };

  return labels[key] || status;
}

// CSS class for the status pill, e.g. "status-waiting"
export function statusClass(status) {
  if (!status) return 'status-pill';
  const key = String(status).toLowerCase().replace(/_/g, '-').replace(/\s+/g, '-');
  return `status-pill status-${key}`;
}

// Format an ISO date/time string as a short local time, e.g. "11:45 AM"
export function formatTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// Format a full date + time for "booked at" style fields
export function formatDateTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// "12 min" / "1 hr 5 min" style waiting time
export function formatWait(minutes) {
  if (minutes === null || minutes === undefined || minutes === '') return '-';
  const total = Math.round(Number(minutes));
  if (Number.isNaN(total)) return '-';
  if (total < 60) return `${total} min`;
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  return mins ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}
