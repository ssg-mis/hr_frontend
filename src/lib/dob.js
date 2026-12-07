// Date of birth as DD/MM/YYYY, always the India (IST) calendar day.
// The API sends "YYYY-MM-DD"; an older full timestamp is converted to the IST day first.
export const fmtDob = (v) => {
  if (!v) return '—';
  const s = String(v);
  let iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  if (!iso) {
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s;
    iso = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
