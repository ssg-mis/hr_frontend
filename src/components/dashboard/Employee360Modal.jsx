import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import {
  X, Loader2, AlertTriangle, User, IndianRupee, CalendarCheck, CalendarDays, Timer, Wallet,
  FileText, TrendingUp, TrendingDown, Phone, Mail, Building2, Briefcase, Clock, Landmark, Utensils,
  Eye, Download, ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import useAuthStore from '../../store/authStore';
import useEscapeKey from '../../lib/useEscapeKey';
import PayslipPreviewModal from '../PayslipPreviewModal';
import { generatePayslipPDF, parsePayslipNumbers } from '../../lib/generatePayslipPDF';
import { fmtDate } from '../../lib/dateFormat';
import { inr, num, SERIES, ChartTip } from './dashboardUtils';
import { leaveYearOf, leaveYearLabel } from '../../lib/leaveYear';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const periodLabel = (p) => {
  if (!p || !/^\d{4}-\d{2}$/.test(p)) return p || '—';
  const [y, m] = p.split('-');
  return y === '2000' ? 'Opening' : `${MONTHS[Number(m) - 1]} ${y}`;
};
/** "2026-12-15 08:55:00" → "08:55 AM" (attendance times are stored as IST wall clock) */
const clock = (v) => {
  if (!v) return '—';
  const m = String(v).match(/(\d{2}):(\d{2})/);
  if (!m) return '—';
  let h = Number(m[1]);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${m[2]} ${ap}`;
};
const hm = (mins) => {
  const n = Math.round(num(mins));
  return n ? `${Math.floor(n / 60)}h ${String(n % 60).padStart(2, '0')}m` : '—';
};

/** Current month on the IST calendar, "YYYY-MM" */
const istMonth = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);
const monthsBack = (fromYm, count) => {
  const out = [];
  let [y, m] = fromYm.split('-').map(Number);
  for (let i = 0; i < count; i += 1) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1; if (m === 0) { m = 12; y -= 1; }
  }
  return out;
};
const dayKind = (d, weeklyOff) => (d.checkIn ? 'present' : d.onLeave ? 'leave' : d.weekday.toUpperCase() === weeklyOff ? 'off' : 'absent');
const KIND_STYLE = {
  present: 'bg-indigo-600 text-white border-indigo-600',
  leave: 'bg-amber-300 text-amber-900 border-amber-300',
  off: 'bg-gray-100 text-gray-500 border-gray-200',
  absent: 'bg-rose-50 text-rose-700 border-rose-200',
};
const KIND_LABEL = { present: 'Present', leave: 'Leave', off: 'Weekly off', absent: 'No punch' };

const STATUS_STYLE = {
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  'Pending HOD': 'bg-amber-50 text-amber-700 border-amber-200',
  'Pending HR': 'bg-amber-50 text-amber-700 border-amber-200',
  Relieved: 'bg-gray-100 text-gray-600 border-gray-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};
const Badge = ({ children }) => (
  <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS_STYLE[children] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
    {children || '—'}
  </span>
);

const Section = ({ title, icon: Icon, children, right }) => (
  <div className="bg-white border border-gray-200 rounded-xl">
    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
      <h4 className="flex items-center gap-2 text-sm font-bold text-gray-800">
        {Icon && <Icon size={16} className="text-indigo-600" />} {title}
      </h4>
      {right}
    </div>
    <div className="p-4">{children}</div>
  </div>
);

const Field = ({ label, value }) => (
  <div className="min-w-0">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{label}</div>
    <div className="text-sm font-medium text-gray-800 break-words">{value || value === 0 ? value : '—'}</div>
  </div>
);

const Mini = ({ label, value, sub }) => (
  <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</div>
    <div className="text-xl font-bold text-gray-900 mt-0.5 tabular-nums">{value}</div>
    {sub && <div className="text-xs text-gray-500 mt-0.5">{sub}</div>}
  </div>
);

const Empty = ({ text = 'No records' }) => <p className="text-sm text-gray-400 py-6 text-center">{text}</p>;

const Table = ({ cols, rows, empty }) =>
  rows?.length ? (
    <div className="overflow-x-auto -mx-4">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500 border-b border-gray-200">
            {cols.map((c) => (
              <th key={c.key} className={`px-4 py-2 font-semibold whitespace-nowrap ${c.right ? 'text-right' : ''}`}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i} className="border-b border-gray-50 hover:bg-gray-50/70">
              {cols.map((c) => (
                <td key={c.key} className={`px-4 py-2 whitespace-nowrap text-gray-700 ${c.right ? 'text-right tabular-nums' : ''}`}>
                  {c.render ? c.render(r) : r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty text={empty} />
  );

const TABS = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'salary', label: 'Salary & Revisions', icon: IndianRupee },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'leave', label: 'Leaves', icon: CalendarDays },
  { id: 'overtime', label: 'Overtime', icon: Timer },
  { id: 'payroll', label: 'Payroll', icon: Wallet },
  { id: 'finance', label: 'Loans & Canteen', icon: Landmark },
  { id: 'documents', label: 'Documents', icon: FileText },
];

/** Full 360° view of one employee. variant "modal" = popup, "page" = inline employee dashboard. */
export function Employee360View({ employeeId, onClose, variant = 'modal', from = '', to = '' }) {
  const isPage = variant === 'page';
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('overview');
  const canPayslip = useAuthStore((st) => st.isAdmin || st.isHR);
  const [payslip, setPayslip] = useState(null);
  const [payslipBusy, setPayslipBusy] = useState('');
  // Attendance tab: chosen month and its day-wise data
  const [attMonth, setAttMonth] = useState(() => (to ? to.slice(0, 7) : istMonth()));
  const [att, setAtt] = useState({ month: '', data: null, error: null });
  // Salary tab: chosen payroll month ('' = latest)
  const [salMonth, setSalMonth] = useState('');
  // Strip covers at most 31 days ending at the chosen To date (same as the backend)
  const stripTitle = (() => {
    if (!(from && to)) return 'Last 31 days';
    const start = new Date(Math.max(Date.parse(from), Date.parse(to) - 30 * 86400e3)).toISOString().slice(0, 10);
    const lbl = (x) => x.split('-').reverse().join('/');
    return start === to ? lbl(to) : `${lbl(start)} – ${lbl(to)}`;
  })();

  useEffect(() => {
    if (!employeeId) return;
    let alive = true;
    setData(null); setError(null); setTab('overview');
    const qs = from && to ? `?${new URLSearchParams({ from, to })}` : '';
    api.get(`/dashboard/employee/${employeeId}/profile${qs}`)
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(e.message || 'Failed to load employee'));
    return () => { alive = false; };
  }, [employeeId, from, to]);

  useEffect(() => {
    if (!employeeId || tab !== 'attendance' || !attMonth) return undefined;
    let alive = true;
    setAtt({ month: attMonth, data: null, error: null });
    api.get(`/dashboard/employee/${employeeId}/attendance?month=${attMonth}`)
      .then((r) => alive && setAtt({ month: attMonth, data: r.data, error: null }))
      .catch((err) => alive && setAtt({ month: attMonth, data: null, error: err.message || 'Failed to load attendance' }));
    return () => { alive = false; };
  }, [employeeId, tab, attMonth]);

  /** Payslip of one payroll month (HR / Admin): action 'view' opens the preview, 'download' saves the PDF */
  const openPayslip = async (period, action = 'view') => {
    if (!e?.code) return;
    setPayslipBusy(`${period}-${action}`);
    try {
      const r = await api.get(`/salaries/payslip?employeeCode=${encodeURIComponent(e.code)}&period=${period}&type=Monthly`);
      const slip = (r.data || [])[0];
      if (!slip) { toast.error(`No saved payslip for ${periodLabel(period)}`); return; }
      const parsed = parsePayslipNumbers(slip);
      if (action === 'download') { generatePayslipPDF(parsed, { action: 'download' }); toast.success('Payslip downloaded'); }
      else setPayslip(parsed);
    } catch (err) {
      toast.error(err.message || 'Failed to load payslip');
    } finally {
      setPayslipBusy('');
    }
  };
  const PayslipButtons = ({ period, compact }) => (canPayslip ? (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={() => openPayslip(period, 'view')} disabled={!!payslipBusy}
        className={`inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 disabled:opacity-50 ${compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'}`}>
        {payslipBusy === `${period}-view` ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />} {compact ? 'View' : 'View payslip'}
      </button>
      <button type="button" onClick={() => openPayslip(period, 'download')} disabled={!!payslipBusy} title="Download PDF"
        className={`inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-50 ${compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'}`}>
        {payslipBusy === `${period}-download` ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} {compact ? 'PDF' : 'Download'}
      </button>
    </span>
  ) : null);

  // Esc closes the popup / goes back from the employee dashboard (a payslip on top closes first)
  useEscapeKey(onClose, !!onClose);

  const e = data?.employee;
  const derived = useMemo(() => {
    if (!data) return null;
    const history = data.salaryHistory || [];
    const changes = history.filter((h) => h.previousTotal != null && num(h.total) !== num(h.previousTotal));
    const first = history[0];
    const current = num(e?.basicSalary) + num(e?.allowanceSalary);
    const growth = first && num(first.total) ? ((current - num(first.total)) / num(first.total)) * 100 : null;
    const balance = (data.leaveBalances || []).find((b) => b.year === leaveYearOf()) || data.leaveBalances?.[0];
    const leaveTaken = (data.leaves || []).filter((l) => l.status === 'Approved').reduce((s, l) => s + num(l.days), 0);
    const otHours = (data.overtime || []).filter((o) => o.status === 'Approved').reduce((s, o) => s + num(o.hours), 0);
    const totalPaid = (data.payroll || []).reduce((s, p) => s + num(p.net), 0);
    const salaryLine = history.map((h) => ({ label: periodLabel(h.effectiveFrom), total: num(h.total) }));
    const attLine = [...(data.attendanceMonthly || [])].reverse().map((m) => ({
      label: `${MONTHS[m.month - 1]} ${String(m.year).slice(2)}`, present: num(m.presentDays), absent: num(m.absentDays),
    }));
    const now = new Date();
    const thisMonth = (data.attendanceMonthly || []).find((m) => m.year === now.getFullYear() && m.month === now.getMonth() + 1);
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const otThisMonth = (data.overtime || []).filter((o) => o.status === 'Approved' && String(o.workDate || '').startsWith(ym)).reduce((s, o) => s + num(o.hours), 0);
    const lastPay = (data.payroll || [])[0];
    let tenure = '—';
    if (e?.joiningDate) {
      const j = new Date(e.joiningDate);
      const months = (now.getFullYear() - j.getFullYear()) * 12 + now.getMonth() - j.getMonth();
      tenure = months >= 12 ? `${Math.floor(months / 12)} yr ${months % 12} mo` : `${Math.max(0, months)} mo`;
    }
    const weeklyOff = (e?.weeklyOff || 'SUN').slice(0, 3).toUpperCase();
    const strip = [...(data.recentAttendance || [])].reverse().map((d) => ({
      ...d,
      kind: d.checkIn ? 'present' : d.onLeave ? 'leave' : d.weekday.toUpperCase() === weeklyOff ? 'off' : 'absent',
    }));
    const stripCount = strip.reduce((a, d) => ({ ...a, [d.kind]: (a[d.kind] || 0) + 1 }), {});
    const cm = data.currentMonth;
    const statRows = (data.payroll || []).filter((p) => /^\d{4}-\d{2}$/.test(p.period) && !p.period.startsWith('2000') && num(p.gross) + num(p.pf) + num(p.esic) > 0);
    const loanTotal = (data.loans || []).reduce((t, l) => t + num(l.loanAmount), 0);
    const loanOutstanding = (data.loans || []).reduce((t, l) => t + (l.outstanding != null ? num(l.outstanding) : Math.max(0, num(l.loanAmount) - num(l.amountPaid || num(l.emiAmount) * num(l.paidEmis)))), 0);
    const canteenTotal = (data.canteen || []).reduce((t, c) => t + num(c.employeeShare), 0);
    return { changes, current, growth, balance, leaveTaken, otHours, totalPaid, salaryLine, attLine, thisMonth, otThisMonth, lastPay, tenure, strip, stripCount,
      cm, statRows, loanTotal, loanOutstanding, canteenTotal };
  }, [data, e]);

  if (!employeeId) return null;

  const weeklyOffCode = (e?.weeklyOff || 'SUN').slice(0, 3).toUpperCase();
  const joinYm = e?.joiningDate ? String(e.joiningDate).slice(0, 7) : '';
  const monthOptions = monthsBack(istMonth(), 24).filter((m) => !joinYm || m >= joinYm);
  if (attMonth && !monthOptions.includes(attMonth)) monthOptions.unshift(attMonth);
  const attPayroll = (data?.payroll || []).find((p) => p.period === attMonth);

  // ── Salary tab: full salary detail of one month ──
  const payrollMonths = (data?.payroll || []).filter((p) => /^\d{4}-\d{2}$/.test(p.period) && !p.period.startsWith('2000'));
  const cmEst = data?.currentMonth && !data.currentMonth.payroll ? data.currentMonth : null;
  const salOptions = [...(cmEst ? [cmEst.period] : []), ...payrollMonths.map((p) => p.period)];
  const salSelDefault = salMonth && salOptions.includes(salMonth) ? salMonth : (payrollMonths[0]?.period || cmEst?.period || '');
  const salSel = salSelDefault;

  const Line = ({ label, value, sub: note, bold, tone }) => (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className={`text-sm ${bold ? 'font-semibold text-gray-800' : 'text-gray-600'}`}>{label}{note && <span className="block text-[11px] text-gray-400">{note}</span>}</dt>
      <dd className={`text-sm tabular-nums ${bold ? 'font-bold' : 'font-semibold'} ${tone || 'text-gray-800'}`}>{value}</dd>
    </div>
  );
  const dayVal = (v) => (v == null || v === '' ? '—' : num(v));

  const SalaryMonthDetail = ({ sel: selIn, showPicker = true }) => {
    const salSel = selIn || salSelDefault;
    if (!salSel) return null;
    const salRow = payrollMonths.find((p) => p.period === salSel);
    if (!salRow && !(cmEst && cmEst.period === salSel)) {
      return showPicker ? null : <div className="text-sm text-gray-500 bg-white border border-gray-200 rounded-xl p-4">No payroll for {periodLabel(salSel)}.</div>;
    }
    const picker = !showPicker ? null : (
      <select value={salSel} onChange={(ev) => setSalMonth(ev.target.value)}
        className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
        {salOptions.map((m) => <option key={m} value={m}>{periodLabel(m)}{cmEst && m === cmEst.period ? ' (till date)' : ''}</option>)}
      </select>
    );
    if (!salRow && cmEst.estimate) {
      const x = cmEst.estimate;
      return (
        <Section title={`Salary of ${periodLabel(salSel)} — till date (estimate)`} icon={Wallet} right={picker}>
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Attendance (till {cmEst.daysSoFar} {periodLabel(salSel)})</div>
              <dl className="divide-y divide-gray-50">
                <Line label="Days in month" value={x.days} />
                <Line label="Present days" value={dayVal(cmEst.presentDays)} />
                <Line label="Payable days so far" value={num(x.payableDays)} bold sub="Present + half days + paid weekly off / leave" />
                <Line label="Approved OT" value={num(x.otHours) ? `${num(x.otHours)} h` : '—'} />
              </dl>
            </div>
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Earnings</div>
              <dl className="divide-y divide-gray-50">
                <Line label="Basic" sub={`${inr(x.basicRate)} ÷ ${x.days} × ${num(x.payableDays)}`} value={inr(x.earnBasic)} />
                <Line label="Allowance" sub={`${inr(x.allowanceRate)} ÷ ${x.days} × ${num(x.payableDays)}`} value={inr(x.earnAllowance)} />
                {num(x.otAmount) > 0 && <Line label="Overtime" sub={`${num(x.otHours)} h × ${inr(x.hourlyRate)}/h (gross ÷ ${x.days} ÷ 8)`} value={inr(x.otAmount)} />}
                <Line label="Gross earned" value={inr(x.earnGross)} bold />
              </dl>
            </div>
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Deductions (est.)</div>
              <dl className="divide-y divide-gray-50">
                <Line label="PF (employee 12%)" sub={num(x.pf) ? `12% × ${inr(x.epfWages)} (basic, cap ${inr(x.pfCap)})` : 'Not applicable'} value={inr(x.pf)} />
                <Line label="ESIC (employee 0.75%)" sub={num(x.esic) ? `0.75% × ${inr(x.earnGross)}` : 'Not applicable'} value={inr(x.esic)} />
                <Line label="EMI / loan" sub={num(x.emiAsPerLoanPage) !== num(x.emi) ? `Loan page EMI ${inr(x.emiAsPerLoanPage)}; capped to balance` : null} value={inr(x.emi)} />
                <Line label="Canteen (this month)" value={inr(x.canteen)} />
                <Line label="Total deductions" value={inr(x.deductions)} bold tone="text-rose-700" />
              </dl>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
            <div className="rounded-xl bg-indigo-600 text-white px-4 py-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-100">Net pay till date (est.)</div>
              <div className="text-2xl font-bold tabular-nums">{inr(x.net)}</div>
              <div className="text-xs text-indigo-100">{inr(x.earnGross)} − {inr(x.deductions)}</div>
            </div>
            <Mini label="Company PF" value={inr(x.companyPf)} sub={num(x.companyPf) ? `EPS ${inr(x.companyEps)} + EPF ${inr(x.companyEpf)}` : 'Not applicable'} />
            <Mini label="Company ESIC" value={inr(x.companyEsic)} sub={num(x.companyEsic) ? '3.25% of gross' : 'Not applicable'} />
            <Mini label="Cost to company" value={inr(x.ctc)} sub="Gross + company PF/ESIC" />
          </div>
          <p className="text-xs text-gray-500 mt-3">Same formula as the Payroll page. Payable days grow daily; holiday-worked OT, bonus and manual edits come only when payroll is run.</p>
        </Section>
      );
    }
    if (!salRow) {
      return (
        <Section title="Salary of the month" icon={Wallet} right={picker}>
          <div className="grid sm:grid-cols-3 gap-3">
            <Mini label={`${periodLabel(salSel)} — earned till date (est.)`} value={inr(cmEst.earned)} sub="Payroll not run yet" />
            <Mini label="Payable days so far" value={`${num(cmEst.payableDays)} / ${cmEst.daysInMonth}`} sub={`Present ${num(cmEst.presentDays)} days`} />
            <Mini label="Monthly salary" value={inr(derived.current)} sub={`Basic ${inr(e.basicSalary)} + Allow. ${inr(e.allowanceSalary)}`} />
          </div>
          <p className="text-xs text-gray-500 mt-3">Estimate = monthly salary × payable days ÷ days in month. OT, deductions and the exact net come when payroll is run.</p>
        </Section>
      );
    }
    const r = salRow;
    const earnTotal = num(r.gross) + num(r.bonus);
    const coTotal = num(r.companyPf) + num(r.companyEsic);
    return (
      <Section title={`Salary of ${periodLabel(r.period)}`} icon={Wallet}
        right={<div className="flex flex-wrap items-center gap-2">{picker}<PayslipButtons period={r.period} compact /></div>}>
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Attendance</div>
            <dl className="divide-y divide-gray-50">
              <Line label="Days in month" value={dayVal(r.periodDays)} />
              <Line label="Present days" value={dayVal(r.presentDays)} />
              <Line label="Weekly off" value={dayVal(r.woDays)} />
              <Line label="Paid leave" value={dayVal(r.paidLeaves)} />
              <Line label="Unpaid leave / absent" value={dayVal(r.unpaidLeaves)} tone="text-rose-700" />
              <Line label="Paid days" value={dayVal(r.daysWorked)} bold />
              <Line label="OT hours" value={num(r.otHours) ? `${num(r.otHours)} h` : '—'} />
            </dl>
          </div>
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Earnings</div>
            <dl className="divide-y divide-gray-50">
              <Line label="Basic" sub={r.basicRate != null ? `Rate ${inr(r.basicRate)}` : null} value={inr(r.basic)} />
              <Line label="Allowance" sub={r.allowanceRate != null ? `Rate ${inr(r.allowanceRate)}` : null} value={inr(r.allowance)} />
              {num(r.otAmount) > 0 && <Line label="Overtime" sub={`${num(r.otHours)} h`} value={inr(r.otAmount)} />}
              {num(r.compensation) > 0 && <Line label="Compensation" value={inr(r.compensation)} />}
              {num(r.leaveAdjustment) !== 0 && <Line label="Leave adjustment" value={inr(r.leaveAdjustment)} />}
              <Line label="Gross earned" value={inr(r.gross)} bold />
              {num(r.bonus) > 0 && <Line label="Bonus" value={inr(r.bonus)} tone="text-emerald-700" />}
            </dl>
          </div>
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Deductions</div>
            <dl className="divide-y divide-gray-50">
              <Line label="PF (employee 12%)" value={inr(r.pf)} />
              <Line label="ESIC (employee 0.75%)" value={inr(r.esic)} />
              {num(r.lwf) > 0 && <Line label="LWF" value={inr(r.lwf)} />}
              <Line label="EMI / loan" value={inr(r.emi)} />
              <Line label="Canteen" value={inr(r.canteen)} />
              {num(r.absentDeduction) > 0 && <Line label="Absent deduction" value={inr(r.absentDeduction)} />}
              {num(r.otherDeductions) > 0 && <Line label="Other" value={inr(r.otherDeductions)} />}
              <Line label="Total deductions" value={inr(r.deductions)} bold tone="text-rose-700" />
            </dl>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div className="rounded-xl bg-indigo-600 text-white px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-100">Net pay</div>
            <div className="text-2xl font-bold tabular-nums">{inr(r.net)}</div>
            <div className="text-xs text-indigo-100">{r.paymentMode || '—'} · {r.source === 'final' ? 'Final sheet' : 'Generated'} · {r.status}</div>
          </div>
          <Mini label="Company PF" value={inr(r.companyPf)} sub={num(r.companyPf) ? `EPS ${inr(r.companyEps)} + EPF ${inr(r.companyEpf)}` : 'Not applicable'} />
          <Mini label="Company ESIC" value={inr(r.companyEsic)} sub={num(r.companyEsic) ? '3.25% of gross' : 'Not applicable'} />
          <Mini label="Cost to company" value={inr(earnTotal + coTotal)} sub={`Gross${num(r.bonus) ? ' + bonus' : ''} + company PF/ESIC`} />
        </div>
      </Section>
    );
  };

  const AttendanceMonthPicker = () => (
    <div className="bg-white border border-gray-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
        <CalendarDays size={16} className="text-indigo-600" /> Month
        <select value={attMonth} onChange={(ev) => setAttMonth(ev.target.value)}
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
          {monthOptions.map((m) => <option key={m} value={m}>{periodLabel(m)}</option>)}
        </select>
      </label>
      <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-gray-500">
        {attPayroll ? (
          <>
            <span>Salary {periodLabel(attMonth)}: <b className="text-gray-800">{inr(attPayroll.net)}</b> net</span>
            <PayslipButtons period={attMonth} />
          </>
        ) : data?.currentMonth?.period === attMonth ? (
          <span>Salary till date (est.): <b className="text-gray-800">{inr(data.currentMonth.earned)}</b> · payroll not run yet · calculation below</span>
        ) : <span>No payroll for {periodLabel(attMonth)}</span>}
      </div>
    </div>
  );

  const AttendanceMonth = () => {
    if (att.error) return <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4">{att.error}</div>;
    if (!att.data || att.month !== attMonth) return <div className="flex items-center justify-center py-10 text-gray-500 gap-2"><Loader2 className="animate-spin" size={18} /> Loading {periodLabel(attMonth)}…</div>;
    const { summary, days } = att.data;
    const list = days.map((d) => ({ ...d, kind: dayKind(d, weeklyOffCode) }));
    const count = list.reduce((a, d) => ({ ...a, [d.kind]: (a[d.kind] || 0) + 1 }), {});
    const workedMin = list.reduce((t, d) => t + num(d.workingMinutes), 0);
    const [y, m] = attMonth.split('-').map(Number);
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday-first calendar
    return (
      <>
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
          <Mini label="Present" value={summary ? num(summary.presentDays) : count.present || 0} />
          <Mini label="Half days" value={summary ? num(summary.halfDays) : '—'} />
          <Mini label="Absent" value={summary ? num(summary.absentDays) : count.absent || 0} />
          <Mini label="Leave" value={summary ? num(summary.leaveDays) : count.leave || 0} />
          <Mini label="Week off" value={summary ? num(summary.weekoffDays) : count.off || 0} />
          <Mini label="Work hours" value={summary ? num(summary.workingHours) : (workedMin / 60).toFixed(1)} />
          <Mini label="Late / early" value={summary ? `${num(summary.lateCount)} / ${num(summary.earlyLeaveCount)}` : '—'} />
          <Mini label="Payable days" value={summary?.payableDays ?? '—'} />
        </div>
        <Section title={`Calendar — ${periodLabel(attMonth)}`} icon={CalendarCheck}
          right={<span className="text-xs text-gray-500">Present {count.present || 0} · Leave {count.leave || 0} · Week off {count.off || 0} · No punch {count.absent || 0}</span>}>
          {list.length ? (
            <>
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-gray-400 mb-1.5">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <div key={w}>{w}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: lead }).map((_, i) => <div key={`b${i}`} />)}
                {list.map((d) => (
                  <div key={d.date} title={`${fmtDate(d.date)} ${d.weekday} · ${KIND_LABEL[d.kind]}${d.leaveCode ? ` (${d.leaveCode})` : ''}`}
                    className={`rounded-lg border px-1.5 py-1 min-h-[54px] ${KIND_STYLE[d.kind]}`}>
                    <div className="text-xs font-bold">{Number(d.date.slice(8, 10))}</div>
                    {d.kind === 'present' ? (
                      <div className="text-[10px] leading-tight opacity-90 tabular-nums">{clock(d.checkIn)}<br />{d.checkOut ? clock(d.checkOut) : '—'}</div>
                    ) : <div className="text-[10px] leading-tight">{d.kind === 'leave' ? d.leaveCode || 'Leave' : d.kind === 'off' ? 'Off' : 'No punch'}</div>}
                  </div>
                ))}
              </div>
            </>
          ) : <Empty text={`No days yet in ${periodLabel(attMonth)}`} />}
        </Section>
        <Section title={`Day-wise punches — ${periodLabel(attMonth)}`} icon={Clock}>
          <Table rows={[...list].reverse()} empty="No days" cols={[
            { key: 'date', label: 'Date', render: (r) => `${fmtDate(r.date)} ${r.weekday}` },
            { key: 'checkIn', label: 'In', render: (r) => clock(r.checkIn) },
            { key: 'checkOut', label: 'Out', render: (r) => clock(r.checkOut) },
            { key: 'workingMinutes', label: 'Worked', right: true, render: (r) => hm(r.workingMinutes) },
            { key: 'shiftTag', label: 'Shift', render: (r) => r.shiftTag || '—' },
            { key: 'kind', label: 'Status', render: (r) => (r.kind === 'present' ? <Badge>Present</Badge>
              : r.kind === 'leave' ? <Badge>{`On leave${r.leaveCode ? ` · ${r.leaveCode}` : ''}`}</Badge>
                : r.kind === 'off' ? <span className="text-xs text-gray-500 font-semibold">Weekly off</span>
                  : <span className="text-xs text-rose-600 font-semibold">No punch</span>) },
          ]} />
        </Section>
      </>
    );
  };

  const content = (
    <>
        {/* Header */}
        <div className={`relative bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-800 text-white ${isPage ? "px-6 py-7 md:px-8" : "px-6 py-5"}`}>
          {onClose && (
            <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-lg hover:bg-white/10" aria-label={isPage ? 'Back to dashboard (Esc)' : 'Close (Esc)'} title={isPage ? 'Back to dashboard (Esc)' : 'Close (Esc)'}>
              <X size={20} />
            </button>
          )}
          {e ? (
            <div className="flex items-center gap-4 pr-10">
              {e.photo ? (
                <img src={e.photo} alt="" className={`${isPage ? 'w-24 h-24' : 'w-16 h-16'} rounded-2xl object-cover border-2 border-white/30`} />
              ) : (
                <div className={`${isPage ? 'w-24 h-24 text-4xl' : 'w-16 h-16 text-2xl'} rounded-2xl bg-white/15 flex items-center justify-center font-bold`}>
                  {(e.name || '?').trim().charAt(0)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-bold truncate">{e.name}</h2>
                  <span className="text-xs font-mono bg-white/15 px-2 py-0.5 rounded">#{e.code}</span>
                  <Badge>{e.status}</Badge>
                </div>
                {canPayslip && derived?.lastPay && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-indigo-100">
                    <span>Latest payslip · {periodLabel(derived.lastPay.period)}</span>
                    <PayslipButtons period={derived.lastPay.period} compact />
                  </div>
                )}
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-indigo-100">
                  <span className="flex items-center gap-1"><Briefcase size={14} />{e.designation || '—'} · {e.department || '—'}</span>
                  <span className="flex items-center gap-1"><Building2 size={14} />{e.company || '—'}</span>
                  {e.phone && <span className="flex items-center gap-1"><Phone size={14} />{e.phone}</span>}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-16 flex items-center text-indigo-100">Employee profile</div>
          )}
        </div>

        {/* Tabs */}
        <div className="bg-white border-b border-gray-200 px-4 overflow-x-auto">
          <div className="flex gap-1 min-w-max">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-3 text-sm font-semibold border-b-2 transition ${
                  tab === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}>
                <t.icon size={15} /> {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className={`${isPage ? "" : "flex-1 overflow-y-auto"} p-4 md:p-6 space-y-4`}>
          {error && (
            <div className="flex items-center gap-2 text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm">
              <AlertTriangle size={18} /> {error}
            </div>
          )}
          {!data && !error && (
            <div className="flex items-center justify-center py-24 text-gray-500 gap-2"><Loader2 className="animate-spin" /> Loading full profile…</div>
          )}

          {data && derived && tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Mini label="Current monthly salary" value={inr(derived.current)} sub={`Basic ${inr(e.basicSalary)} + Allow. ${inr(e.allowanceSalary)}`} />
                <Mini label="Salary growth" value={derived.growth == null ? '—' : `${derived.growth >= 0 ? '+' : ''}${derived.growth.toFixed(1)}%`}
                  sub={`${derived.changes.length} revision${derived.changes.length === 1 ? '' : 's'} on record`} />
                <Mini label="Leaves taken" value={`${derived.leaveTaken} days`}
                  sub={derived.balance ? `${derived.balance.leaveCode} balance ${num(derived.balance.allowed) - num(derived.balance.consumed)} / ${derived.balance.allowed}` : 'No balance set'} />
                <Mini label="Overtime approved" value={`${derived.otHours.toFixed(1)} h`} sub={`${(data.overtime || []).length} requests`} />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Mini label="Service" value={derived.tenure} sub={`Joined ${fmtDate(e.joiningDate) || '—'}`} />
                <Mini label="This month present" value={derived.thisMonth ? `${num(derived.thisMonth.presentDays)} days` : '—'}
                  sub={derived.thisMonth ? `Absent ${num(derived.thisMonth.absentDays)} · Late ${num(derived.thisMonth.lateCount)}` : 'No summary yet'} />
                <Mini label="OT this month" value={`${derived.otThisMonth.toFixed(1)} h`} sub={e.overtimeEnabled ? 'Overtime allowed' : 'Overtime not enabled'} />
                {derived.cm ? (
                  <Mini label={`${periodLabel(derived.cm.period)} salary${derived.cm.estimated ? ' (till date)' : ''}`}
                    value={inr(derived.cm.estimated ? derived.cm.earned : derived.cm.payroll.net)}
                    sub={derived.cm.estimated
                      ? `Est. · ${num(derived.cm.payableDays)} payable days of ${derived.cm.daysInMonth}${derived.lastPay ? ` · ${periodLabel(derived.lastPay.period)} paid ${inr(derived.lastPay.net)}` : ''}`
                      : `Net paid · gross ${inr(derived.cm.payroll.gross)}`} />
                ) : (
                  <Mini label="Last net pay" value={derived.lastPay ? inr(derived.lastPay.net) : '—'} sub={derived.lastPay ? periodLabel(derived.lastPay.period) : 'No payroll yet'} />
                )}
              </div>
              <Section title={stripTitle} icon={CalendarCheck}
                right={<span className="text-xs text-gray-500">Present {derived.stripCount.present || 0} · Leave {derived.stripCount.leave || 0} · Week off {derived.stripCount.off || 0} · No punch {derived.stripCount.absent || 0}</span>}>
                <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(31, minmax(0, 1fr))' }}>
                  {derived.strip.map((d) => (
                    <div key={d.date} title={`${fmtDate(d.date)} ${d.weekday} · ${d.kind === 'present' ? `${clock(d.checkIn)} – ${clock(d.checkOut)}` : d.kind === 'leave' ? 'On leave' : d.kind === 'off' ? 'Weekly off' : 'No punch'}`}
                      className={`h-9 rounded-md flex items-end justify-center pb-0.5 text-[10px] font-semibold ${
                        d.kind === 'present' ? 'bg-indigo-600 text-white' : d.kind === 'leave' ? 'bg-amber-300 text-amber-900' : d.kind === 'off' ? 'bg-gray-200 text-gray-600' : 'bg-rose-100 text-rose-700'}`}>
                      {d.date.slice(8, 10)}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-4 mt-3 text-xs text-gray-600">
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-indigo-600" />Present</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-300" />Leave</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-gray-200" />Weekly off</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-rose-100 border border-rose-200" />No punch</span>
                </div>
              </Section>
              <div className="grid lg:grid-cols-2 gap-4">
                <Section title="Salary over time" icon={TrendingUp}>
                  {derived.salaryLine.length > 1 ? (
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={derived.salaryLine} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke="#eef0f3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} tickFormatter={(v) => inr(v, true)} width={60} />
                          <Tooltip content={<ChartTip fmt={(v) => inr(v)} />} />
                          <Line type="stepAfter" dataKey="total" name="Monthly salary" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, fill: SERIES[0], stroke: '#fff', strokeWidth: 2 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : <Empty text="Only one salary record so far" />}
                </Section>
                <Section title="Present days per month" icon={CalendarDays}>
                  {derived.attLine.length ? (
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={derived.attLine} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke="#eef0f3" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                          <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} width={30} allowDecimals={false} />
                          <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => `${v} days`} />} />
                          <Bar dataKey="present" name="Present days" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={32} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : <Empty text="No monthly attendance yet" />}
                </Section>
              </div>
              <div className="grid lg:grid-cols-2 gap-4">
                <Section title="Personal" icon={User}>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Father's name" value={e.fatherName} />
                    <Field label="Gender" value={e.gender} />
                    <Field label="Date of birth" value={fmtDate(e.dob)} />
                    <Field label="Blood group" value={e.bloodGroup} />
                    <Field label="Qualification" value={e.qualification} />
                    <Field label="Marital status" value={e.maritalStatus} />
                    <Field label="Aadhaar" value={e.aadharNo} />
                    <Field label="PAN" value={e.panNo} />
                    <Field label="Email" value={e.email} />
                    <Field label="Phone" value={e.phone} />
                    <div className="col-span-2"><Field label="Address" value={e.address} /></div>
                  </div>
                </Section>
                <Section title="Job" icon={Briefcase}>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Joining date" value={fmtDate(e.joiningDate)} />
                    <Field label="Confirmation" value={fmtDate(e.confirmDate)} />
                    <Field label="Left on" value={fmtDate(e.leftDate)} />
                    <Field label="HOD" value={e.hodName} />
                    <Field label="Shift" value={e.shift ? `${e.shift}${e.shiftStart ? ` (${e.shiftStart}–${e.shiftEnd})` : ''}` : null} />
                    <Field label="Weekly off" value={e.weeklyOff} />
                    <Field label="Overtime allowed" value={e.overtimeEnabled ? 'Yes' : 'No'} />
                    <Field label="Login username" value={e.username} />
                    <Field label="Pay mode" value={e.payMode} />
                    <Field label="Bank A/c · IFSC" value={e.bankAccountNo ? `${e.bankAccountNo} · ${e.ifscCode || '—'}` : null} />
                    <Field label="PF" value={e.pfOptedIn ? `Yes · UAN ${e.uanNumber || '—'}` : 'No'} />
                    <Field label="ESIC" value={e.esicOptedIn ? `Yes · ${e.esicNumber || '—'}` : 'No'} />
                  </div>
                </Section>
              </div>
              {(data.resignation || []).length > 0 && (
                <Section title="Resignation" icon={FileText}>
                  <Table rows={data.resignation} cols={[
                    { key: 'requestedAt', label: 'Requested', render: (r) => fmtDate(r.requestedAt) },
                    { key: 'stage', label: 'Stage', render: (r) => <Badge>{r.stage}</Badge> },
                    { key: 'reason', label: 'Reason' },
                    { key: 'lastWorkingDay', label: 'Last working day', render: (r) => fmtDate(r.lastWorkingDay) },
                    { key: 'finalSettlement', label: 'Settlement', right: true, render: (r) => (r.finalSettlement ? inr(r.finalSettlement) : '—') },
                  ]} />
                </Section>
              )}
            </>
          )}

          {data && derived && tab === 'salary' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Mini label="Current gross / month" value={inr(derived.current)} />
                <Mini label="Basic" value={inr(e.basicSalary)} />
                <Mini label="Allowance" value={inr(e.allowanceSalary)} />
                <Mini label="Total paid (payroll)" value={inr(derived.totalPaid)} sub={`${(data.payroll || []).length} months`} />
              </div>
              <SalaryMonthDetail />
              {data.statutory && (
                <Section title="PF & ESIC distribution — current salary (full month)" icon={ShieldCheck}
                  right={<span className="text-xs text-gray-500">PF on basic (wage cap ₹25,000) · EPS 8.33% on wages up to ₹15,000 (max ₹1,250), rest EPF · ESIC on gross up to ₹21,000</span>}>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-gray-200 p-4">
                      <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">Employee share (cut from salary)</div>
                      <dl className="space-y-1.5 text-sm">
                        <div className="flex justify-between"><dt className="text-gray-600">PF 12% of basic</dt><dd className="font-semibold tabular-nums">{data.statutory.pfApplies ? inr(data.statutory.employee.pf) : <span className="text-gray-400">Not applicable</span>}</dd></div>
                        <div className="flex justify-between"><dt className="text-gray-600">ESIC 0.75% of gross</dt><dd className="font-semibold tabular-nums">{data.statutory.esicApplies ? inr(data.statutory.employee.esic) : <span className="text-gray-400">Not applicable</span>}</dd></div>
                        <div className="flex justify-between border-t border-gray-100 pt-1.5"><dt className="font-semibold text-gray-800">Total deduction</dt><dd className="font-bold tabular-nums">{inr(data.statutory.employee.total)}</dd></div>
                        <div className="flex justify-between"><dt className="text-gray-600">In-hand (before EMI / canteen)</dt><dd className="font-bold text-emerald-700 tabular-nums">{inr(data.statutory.inHand)}</dd></div>
                      </dl>
                    </div>
                    <div className="rounded-xl border border-gray-200 p-4">
                      <div className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">Company share (paid by employer)</div>
                      <dl className="space-y-1.5 text-sm">
                        <div className="flex justify-between"><dt className="text-gray-600">PF 12% (EPS {inr(data.statutory.company.eps)} + EPF {inr(data.statutory.company.epf)})</dt><dd className="font-semibold tabular-nums">{data.statutory.pfApplies ? inr(data.statutory.company.pf) : <span className="text-gray-400">Not applicable</span>}</dd></div>
                        <div className="flex justify-between"><dt className="text-gray-600">ESIC 3.25% of gross</dt><dd className="font-semibold tabular-nums">{data.statutory.esicApplies ? inr(data.statutory.company.esic) : <span className="text-gray-400">Not applicable</span>}</dd></div>
                        <div className="flex justify-between border-t border-gray-100 pt-1.5"><dt className="font-semibold text-gray-800">Total company contribution</dt><dd className="font-bold tabular-nums">{inr(data.statutory.company.total)}</dd></div>
                        <div className="flex justify-between"><dt className="text-gray-600">Cost to company (gross + company share)</dt><dd className="font-bold text-indigo-700 tabular-nums">{inr(data.statutory.ctc)}</dd></div>
                      </dl>
                    </div>
                  </div>
                </Section>
              )}
              <Section title="PF & ESIC — month-wise (from payroll)" icon={ShieldCheck}
                right={<span className="text-xs text-gray-500">Employee + company share of each payroll month</span>}>
                <Table rows={derived.statRows} empty="No payroll yet" cols={[
                  { key: 'period', label: 'Month', render: (r) => periodLabel(r.period) },
                  { key: 'gross', label: 'Earned gross', right: true, render: (r) => inr(r.gross) },
                  { key: 'pf', label: 'Emp. PF', right: true, render: (r) => inr(r.pf) },
                  { key: 'esic', label: 'Emp. ESIC', right: true, render: (r) => inr(r.esic) },
                  { key: 'companyPf', label: 'Co. PF', right: true, render: (r) => (num(r.companyPf) ? <span title={`EPS ${inr(r.companyEps)} + EPF ${inr(r.companyEpf)}`}>{inr(r.companyPf)}</span> : inr(0)) },
                  { key: 'companyEps', label: 'EPS / EPF', right: true, render: (r) => (num(r.companyPf) ? <span className="text-gray-500">{inr(r.companyEps)} / {inr(r.companyEpf)}</span> : '—') },
                  { key: 'companyEsic', label: 'Co. ESIC', right: true, render: (r) => inr(r.companyEsic) },
                  { key: 'tot', label: 'Total PF + ESIC', right: true, render: (r) => <b>{inr(num(r.pf) + num(r.esic) + num(r.companyPf) + num(r.companyEsic))}</b> },
                ]} />
              </Section>
              {derived.salaryLine.length > 1 && (
                <Section title="Salary over time" icon={TrendingUp}>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={derived.salaryLine} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke="#eef0f3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} tickFormatter={(v) => inr(v, true)} width={60} />
                        <Tooltip content={<ChartTip fmt={(v) => inr(v)} />} />
                        <Line type="stepAfter" dataKey="total" name="Monthly salary" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, fill: SERIES[0], stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Section>
              )}
              <Section title="Salary history (kab kitna badha)" icon={IndianRupee}>
                <Table rows={[...(data.salaryHistory || [])].reverse()} empty="No salary history" cols={[
                  { key: 'effectiveFrom', label: 'Effective', render: (r) => periodLabel(r.effectiveFrom) },
                  { key: 'changeType', label: 'Type', render: (r) => <Badge>{r.changeType}</Badge> },
                  { key: 'basic', label: 'Basic', right: true, render: (r) => inr(r.basic) },
                  { key: 'allowance', label: 'Allowance', right: true, render: (r) => inr(r.allowance) },
                  { key: 'total', label: 'Total', right: true, render: (r) => <b>{inr(r.total)}</b> },
                  {
                    key: 'diff', label: 'Change', right: true, render: (r) => {
                      if (r.previousTotal == null) return '—';
                      const d = num(r.total) - num(r.previousTotal);
                      if (!d) return <span className="text-gray-400">No change</span>;
                      const pct = num(r.previousTotal) ? ` (${((d / num(r.previousTotal)) * 100).toFixed(1)}%)` : '';
                      return (
                        <span className={`inline-flex items-center gap-1 font-semibold ${d > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {d > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{d > 0 ? '+' : ''}{inr(d)}{pct}
                        </span>
                      );
                    },
                  },
                  { key: 'remarks', label: 'Remarks', render: (r) => <span className="text-gray-500">{r.remarks || '—'}</span> },
                ]} />
              </Section>
            </>
          )}

          {data && derived && tab === 'attendance' && (
            <>
              <AttendanceMonthPicker />
              {derived.attLine.length > 0 && (
                <Section title="Present days per month" icon={CalendarCheck}>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={derived.attLine} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke="#eef0f3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} width={30} allowDecimals={false} />
                        <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => `${v} days`} />} />
                        <Bar dataKey="present" name="Present days" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Section>
              )}
              <Section title="Monthly summary" icon={CalendarDays}>
                <Table rows={data.attendanceMonthly} empty="No monthly attendance yet" cols={[
                  { key: 'm', label: 'Month', render: (r) => {
                    const ym = `${r.year}-${String(r.month).padStart(2, '0')}`;
                    return <button type="button" onClick={() => setAttMonth(ym)} className={`font-semibold hover:underline ${ym === attMonth ? 'text-indigo-700' : 'text-gray-700'}`}>{MONTHS[r.month - 1]} {r.year}</button>;
                  } },
                  { key: 'presentDays', label: 'Present', right: true },
                  { key: 'halfDays', label: 'Half', right: true },
                  { key: 'absentDays', label: 'Absent', right: true },
                  { key: 'leaveDays', label: 'Leave', right: true },
                  { key: 'weekoffDays', label: 'Week off', right: true },
                  { key: 'workingHours', label: 'Work hrs', right: true },
                  { key: 'lateCount', label: 'Late', right: true },
                  { key: 'earlyLeaveCount', label: 'Early out', right: true },
                  { key: 'payableDays', label: 'Payable', right: true, render: (r) => <b>{r.payableDays ?? '—'}</b> },
                ]} />
              </Section>
              <AttendanceMonth />
              <SalaryMonthDetail sel={attMonth} showPicker={false} />
            </>
          )}

          {data && derived && tab === 'leave' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {(data.leaveBalances || []).map((b) => (
                  <Mini key={`${b.leaveCode}-${b.year}`} label={`${b.leaveCode} balance ${leaveYearLabel(b.year)}`}
                    value={`${num(b.allowed) - num(b.consumed)} / ${b.allowed}`} sub={`${b.consumed} used`} />
                ))}
                <Mini label="Approved leave days" value={derived.leaveTaken} sub={`${(data.leaves || []).length} applications`} />
              </div>
              <Section title="Leave history (kab kitna liya)" icon={CalendarDays}>
                <Table rows={data.leaves} empty="No leave applied" cols={[
                  { key: 'startDate', label: 'From', render: (r) => fmtDate(r.startDate) },
                  { key: 'endDate', label: 'To', render: (r) => fmtDate(r.endDate) },
                  { key: 'days', label: 'Days', right: true },
                  { key: 'leaveCode', label: 'Type', render: (r) => `${r.leaveCode || ''} ${r.leaveType ? `· ${r.leaveType}` : ''}` },
                  { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
                  { key: 'remark', label: 'Reason', render: (r) => <span className="text-gray-500">{r.remark || '—'}</span> },
                  { key: 'appliedAt', label: 'Applied on', render: (r) => fmtDate(r.appliedAt) },
                ]} />
              </Section>
            </>
          )}

          {data && derived && tab === 'overtime' && (
            <Section title="Overtime requests" icon={Timer} right={<span className="text-xs text-gray-500">Approved total {derived.otHours.toFixed(1)} h</span>}>
              <Table rows={data.overtime} empty="No overtime" cols={[
                { key: 'workDate', label: 'Work date', render: (r) => fmtDate(r.workDate) },
                { key: 'number', label: 'Request #' },
                { key: 'hours', label: 'Hours', right: true, render: (r) => num(r.hours).toFixed(1) },
                { key: 'hodStatus', label: 'HOD', render: (r) => <Badge>{r.hodStatus}</Badge> },
                { key: 'hrStatus', label: 'HR', render: (r) => <Badge>{r.hrStatus}</Badge> },
                { key: 'status', label: 'Final', render: (r) => <Badge>{r.status}</Badge> },
                { key: 'reason', label: 'Reason', render: (r) => <span className="text-gray-500">{r.reason || '—'}</span> },
              ]} />
            </Section>
          )}

          {data && derived && tab === 'payroll' && (
            <>
            <SalaryMonthDetail />
            <Section title="Payroll history (har mahine kitna diya)" icon={Wallet}
              right={<span className="text-xs text-gray-500">Month pe click karke upar poori detail dekhein · Total net paid {inr(derived.totalPaid)}</span>}>
              <Table rows={data.payroll} empty="No payroll generated" cols={[
                { key: 'period', label: 'Month', render: (r) => (salOptions.includes(r.period)
                  ? <button type="button" onClick={() => setSalMonth(r.period)}
                      className={`font-semibold hover:underline ${r.period === salSel ? 'text-indigo-700' : 'text-indigo-600'}`}>
                      {periodLabel(r.period)}{r.period === salSel ? ' ●' : ''}
                    </button>
                  : periodLabel(r.period)) },
                { key: 'daysWorked', label: 'Days', right: true, render: (r) => num(r.daysWorked) },
                { key: 'gross', label: 'Gross', right: true, render: (r) => inr(r.gross) },
                { key: 'otAmount', label: 'OT', right: true, render: (r) => (num(r.otAmount) ? `${inr(r.otAmount)} (${num(r.otHours)}h)` : '—') },
                { key: 'pf', label: 'PF', right: true, render: (r) => inr(r.pf) },
                { key: 'esic', label: 'ESIC', right: true, render: (r) => inr(r.esic) },
                { key: 'emi', label: 'EMI', right: true, render: (r) => inr(r.emi) },
                { key: 'canteen', label: 'Canteen', right: true, render: (r) => inr(r.canteen) },
                { key: 'net', label: 'Net pay', right: true, render: (r) => <b>{inr(r.net)}</b> },
                { key: 'source', label: '', render: (r) => <span className="text-[11px] text-gray-400">{r.source === 'final' ? 'Final sheet' : 'Generated'}</span> },
                ...(canPayslip ? [{ key: 'slip', label: 'Payslip', render: (r) => (/^\d{4}-\d{2}$/.test(r.period) && !r.period.startsWith('2000') ? <PayslipButtons period={r.period} compact /> : '—') }] : []),
              ]} />
            </Section>
            </>
          )}

          {data && derived && tab === 'finance' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Mini label="Loan amount" value={inr(derived.loanTotal)} sub={`${(data.loans || []).length} loan${(data.loans || []).length === 1 ? '' : 's'}`} />
                <Mini label="Loan outstanding" value={inr(derived.loanOutstanding)} />
                <Mini label="Canteen amount" value={inr(derived.canteenTotal)} sub={`Last ${(data.canteen || []).length} months`} />
                <Mini label="Canteen this month" value={inr((data.canteen || []).find((c) => c.period === istMonth())?.employeeShare || 0)} sub={periodLabel(istMonth())} />
              </div>
              <Section title="Loans" icon={Landmark} right={<span className="text-xs text-gray-500">Paid = EMI cut in payroll + manual payments</span>}>
                <Table rows={data.loans} empty="No loans" cols={[
                  { key: 'createdAt', label: 'Taken on', render: (r) => fmtDate(r.createdAt) },
                  { key: 'loanType', label: 'Type' },
                  { key: 'loanAmount', label: 'Loan amount', right: true, render: (r) => <b>{inr(r.loanAmount)}</b> },
                  { key: 'emiAmount', label: 'EMI / month', right: true, render: (r) => inr(r.emiAmount) },
                  { key: 'inst', label: 'EMIs paid', right: true, render: (r) => (r.paidInstallments != null ? `${num(r.paidInstallments)} / ${num(r.tenure)}` : `${num(r.paidEmis)} / ${num(r.tenure)}`) },
                  { key: 'recovered', label: 'Paid', right: true, render: (r) => <span title="EMI cut in payroll + manual payments">{inr(r.recovered != null ? r.recovered : (num(r.amountPaid) || num(r.emiAmount) * num(r.paidEmis)))}</span> },
                  { key: 'out', label: 'Outstanding', right: true, render: (r) => (r.outstanding != null
                    ? (num(r.outstanding) <= 0 ? <Badge>Fully recovered</Badge> : <b>{inr(r.outstanding)}</b>)
                    : inr(Math.max(0, num(r.loanAmount) - (num(r.amountPaid) || num(r.emiAmount) * num(r.paidEmis))))) },
                  { key: 'next', label: 'Next EMI', right: true, render: (r) => (r.nextEmi != null ? inr(r.nextEmi) : '—') },
                ]} />
              </Section>
              <Section title="Canteen amount (monthly)" icon={Utensils}>
                <Table rows={data.canteen} empty="No canteen usage" cols={[
                  { key: 'period', label: 'Month', render: (r) => periodLabel(r.period) },
                  { key: 'meals', label: 'Meals', right: true },
                  { key: 'employeeShare', label: 'Canteen amount', right: true, render: (r) => <b>{inr(r.employeeShare)}</b> },
                ]} />
              </Section>
            </>
          )}

          {data && tab === 'documents' && (
            <Section title="Documents" icon={FileText}>
              <Table rows={data.documents} empty="No documents uploaded" cols={[
                { key: 'docType', label: 'Type' },
                { key: 'fileName', label: 'File', render: (r) => (r.fileUrl
                  ? <a href={r.fileUrl} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">{r.fileName || 'Open'}</a>
                  : r.fileName || '—') },
                { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
                { key: 'expiryDate', label: 'Expiry', render: (r) => fmtDate(r.expiryDate) || '—' },
                { key: 'createdAt', label: 'Uploaded', render: (r) => fmtDate(r.createdAt) },
              ]} />
              {e?.email && <p className="text-xs text-gray-400 mt-3 flex items-center gap-1"><Mail size={12} /> {e.email}</p>}
            </Section>
          )}
        </div>
    </>
  );

  const slipModal = payslip && <PayslipPreviewModal isOpen onClose={() => setPayslip(null)} payslipData={payslip} />;
  if (isPage) {
    return <div className="relative bg-slate-50 rounded-2xl border border-gray-200 shadow-sm overflow-hidden">{content}{slipModal}</div>;
  }
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 backdrop-blur-sm p-0 md:p-6" onClick={onClose}>
      <div className="relative w-full max-w-6xl bg-slate-50 md:rounded-2xl shadow-2xl flex flex-col overflow-hidden" onClick={(ev) => ev.stopPropagation()}>
        {content}
      </div>
      {slipModal && <div onClick={(ev) => ev.stopPropagation()}>{slipModal}</div>}
    </div>
  );
}

export default function Employee360Modal({ employeeId, onClose, from, to }) {
  return <Employee360View employeeId={employeeId} onClose={onClose} variant="modal" from={from} to={to} />;
}
