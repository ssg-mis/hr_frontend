// Central date/time display formatting for the whole app: DD/MM/YYYY (India / IST).
// Use these instead of toLocaleDateString()/toLocaleString() so every screen shows the same format.
// (Internal values / API payloads / <input type="date"> values stay ISO YYYY-MM-DD.)

const IST = 'Asia/Kolkata';
const ISO_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const partsOf = (date, withTime) => {
  const opts = { timeZone: IST, day: '2-digit', month: '2-digit', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit', hour12: true });
  const out = {};
  for (const p of new Intl.DateTimeFormat('en-GB', opts).formatToParts(date)) out[p.type] = p.value;
  return out;
};

const toDate = (v) => {
  if (v instanceof Date) return v;
  return new Date(v);
};

const empty = (v) => v === null || v === undefined || v === '';

/** 05/10/2026 */
export const fmtDate = (v) => {
  if (empty(v)) return '';
  if (typeof v === 'string' && ISO_DATE_ONLY.test(v)) {
    const [y, m, d] = v.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = toDate(v);
  if (Number.isNaN(dt.getTime())) return String(v);
  const p = partsOf(dt, false);
  return `${p.day}/${p.month}/${p.year}`;
};

/** 05/10/2026, 02:30 PM */
export const fmtDateTime = (v) => {
  if (empty(v)) return '';
  const dt = toDate(v);
  if (Number.isNaN(dt.getTime())) return String(v);
  const p = partsOf(dt, true);
  return `${p.day}/${p.month}/${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod || '').toUpperCase()}`.trim();
};

/** 02:30 PM */
export const fmtTime = (v, { seconds = false } = {}) => {
  if (empty(v)) return '';
  const dt = toDate(v);
  if (Number.isNaN(dt.getTime())) return String(v);
  return dt.toLocaleTimeString('en-IN', {
    timeZone: IST, hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hour12: true,
  }).toUpperCase();
};

/** Today's date (IST) as DD/MM/YYYY */
export const fmtToday = () => fmtDate(new Date());
