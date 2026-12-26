import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Timer, Loader2, ArrowUpRight } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/dateFormat';
import { leaveYearOf, leaveYearLabel } from '../lib/leaveYear';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym) => (ym ? `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : '');
const hrs = (v) => `${(Number(v) || 0).toFixed(1).replace(/\.0$/, '')} h`;
const STATUS = {
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  'Pending HOD': 'bg-amber-50 text-amber-700 border-amber-200',
  'Pending HR': 'bg-amber-50 text-amber-700 border-amber-200',
};
const Badge = ({ s }) => <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS[s] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>{s}</span>;
const Stat = ({ label, value, sub, tone = 'text-gray-900' }) => (
  <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</div>
    <div className={`text-2xl font-bold tabular-nums mt-0.5 ${tone}`}>{value}</div>
    {sub && <div className="text-xs text-gray-500 mt-0.5">{sub}</div>}
  </div>
);

/** Logged-in employee's own leave & OT summary (My Profile). */
export default function MyLeaveOtSummary() {
  const thisYear = leaveYearOf(); // financial year, April to March
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    setData(null); setError(null);
    api.get(`/dashboard/my-summary?year=${year}`)
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(e.message || 'Could not load your leave / OT summary'));
    return () => { alive = false; };
  }, [year]);

  if (error) return null; // e.g. login without an employee record — keep My Profile as before
  const lv = data?.leave;
  const ot = data?.overtime;
  const nl = lv?.types?.find((t) => t.code === 'NL') || lv?.types?.find((t) => t.hasBalance);

  return (
    <div className="bg-white rounded-xl shadow-lg border p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-gray-800">My Leave &amp; Overtime</h3>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
          {[thisYear, thisYear - 1, thisYear - 2].map((y) => <option key={y} value={y}>{leaveYearLabel(y)}</option>)}
        </select>
      </div>

      {!data ? (
        <div className="flex items-center justify-center py-8 text-gray-500 gap-2 text-sm"><Loader2 size={16} className="animate-spin" /> Loading…</div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Leave */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-2 text-sm font-bold text-gray-700"><CalendarDays size={16} className="text-indigo-600" /> Leave {leaveYearLabel(data.year)}</h4>
              <Link to="/leave-request" className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-0.5">Apply / history <ArrowUpRight size={12} /></Link>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Approved" value={`${lv.approvedDays} d`} tone="text-emerald-700" sub="Leave taken" />
              <Stat label="Pending" value={`${lv.pendingDays} d`} tone="text-amber-700" sub="Awaiting approval" />
              <Stat label="Balance left" value={nl?.remaining != null ? `${nl.remaining} d` : '—'}
                sub={nl?.remaining != null ? `${nl.code}: opening ${nl.opening}${nl.consumed ? ` − earlier ${nl.consumed}` : ''} − approved ${nl.approved}` : 'No balance set'} />
            </div>
            {lv.types.length > 1 && (
              <div className="text-xs text-gray-600 space-y-1">
                {lv.types.map((t) => (
                  <div key={t.code} className="flex justify-between border-b border-gray-50 py-1">
                    <span className="font-medium">{t.name} ({t.code})</span>
                    <span className="tabular-nums">approved {t.approved} · pending {t.pending}{t.remaining != null ? ` · left ${t.remaining}` : ''}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="rounded-lg border border-gray-100">
              {lv.recent.length ? lv.recent.map((l) => (
                <div key={l.id} className="flex items-center justify-between px-3 py-2 text-sm border-b border-gray-50 last:border-0">
                  <span className="text-gray-700">{fmtDate(l.startDate)}{l.endDate !== l.startDate ? ` – ${fmtDate(l.endDate)}` : ''} <span className="text-gray-400">· {l.days} d · {l.code}</span></span>
                  <Badge s={l.status} />
                </div>
              )) : <p className="text-sm text-gray-400 text-center py-4">No leave in {leaveYearLabel(data.year)}</p>}
            </div>
          </div>

          {/* Overtime */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="flex items-center gap-2 text-sm font-bold text-gray-700"><Timer size={16} className="text-indigo-600" /> Overtime (approved hours)</h4>
              <Link to="/overtime-management" className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-0.5">OT requests <ArrowUpRight size={12} /></Link>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="This month" value={hrs(ot.approvedThisMonth)} tone="text-indigo-700" sub={monthLabel(new Date().toISOString().slice(0, 7))} />
              <Stat label={leaveYearLabel(data.year)} value={hrs(ot.approvedYear)} sub={`${ot.approvedRequestsYear} approved requests`} />
              <Stat label="Pending" value={hrs(ot.pendingHours)} tone="text-amber-700" sub={`${ot.pendingRequests} awaiting approval`} />
            </div>
            <p className="text-xs text-gray-500">All-time approved OT: <b className="text-gray-700">{hrs(ot.approvedAllTime)}</b>{ot.rejectedYear ? ` · ${ot.rejectedYear} rejected in ${leaveYearLabel(data.year)}` : ''}</p>
            {ot.monthly.length > 0 && (
              <div className="rounded-lg border border-gray-100">
                <div className="grid grid-cols-3 px-3 py-1.5 text-[11px] font-semibold uppercase text-gray-400 border-b border-gray-100"><span>Month</span><span className="text-right">Approved</span><span className="text-right">Pending</span></div>
                {ot.monthly.map((m) => (
                  <div key={m.month} className="grid grid-cols-3 px-3 py-1.5 text-sm border-b border-gray-50 last:border-0 tabular-nums">
                    <span className="text-gray-700">{monthLabel(m.month)}</span>
                    <span className="text-right font-semibold text-gray-800">{hrs(m.approved)}</span>
                    <span className="text-right text-amber-700">{Number(m.pending) ? hrs(m.pending) : '—'}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="rounded-lg border border-gray-100">
              {ot.recent.length ? ot.recent.map((o) => (
                <div key={o.id} className="flex items-center justify-between px-3 py-2 text-sm border-b border-gray-50 last:border-0">
                  <span className="text-gray-700">{fmtDate(o.workDate)} <span className="text-gray-400">· {hrs(o.hours)}</span></span>
                  <Badge s={o.status} />
                </div>
              )) : <p className="text-sm text-gray-400 text-center py-4">No OT requests yet</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
