import React, { useEffect, useState } from 'react';
import api from '../lib/api';

/**
 * Normal Leave balance of an employee for the year of the request.
 * Approved Normal Leave is deducted from it (opening - used = remaining); pending days are shown separately.
 * `requestedDays` (optional) warns when the request is more than what is left.
 */
const NormalLeaveBalance = ({ employeeId, year, requestedDays = 0, className = '' }) => {
  const [bal, setBal] = useState(null);

  useEffect(() => {
    if (!employeeId) { setBal(null); return; }
    let alive = true;
    api.get(`/leaves/normal-balance/${employeeId}?year=${year || new Date().getFullYear()}`)
      .then((r) => { if (alive) setBal(r?.data || null); })
      .catch(() => { if (alive) setBal(null); });
    return () => { alive = false; };
  }, [employeeId, year]);

  if (!bal) return null;
  const used = bal.consumed + bal.taken;
  const left = bal.remaining - bal.pending;
  const over = requestedDays > 0 && requestedDays > left;

  return (
    <div className={`mt-1.5 rounded-md border px-3 py-2 text-xs ${over || left <= 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-100 bg-emerald-50 text-emerald-800'} ${className}`}>
      <div className="font-semibold">
        Normal Leave {bal.year}: {bal.remaining} day(s) left
        <span className="font-normal"> (opening {bal.opening} − used {used})</span>
      </div>
      {bal.pending > 0 && <div>{bal.pending} day(s) already pending approval.</div>}
      {over && <div className="font-semibold mt-0.5">⚠️ This request ({requestedDays} day(s)) is more than the balance left ({Math.max(0, left)}).</div>}
      <div className="text-[11px] opacity-80 mt-0.5">Deducted from the balance once HR approves.</div>
    </div>
  );
};

export default NormalLeaveBalance;
