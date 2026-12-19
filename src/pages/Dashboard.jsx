import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import {
  Users, UserCheck, CalendarDays, UserX, IndianRupee, Timer, ClipboardList, Landmark, Loader2, AlertTriangle,
  Building2, TrendingUp, Search, Cake, Award, ArrowUpRight, ChevronLeft, ChevronRight, ChevronsUpDown,
  Activity, Briefcase, Utensils, FileText, RefreshCw, ShieldAlert, Sun, Cake as CakeIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import useAuthStore from '../store/authStore';
import { fmtDate } from '../lib/dateFormat';
import Employee360Modal, { Employee360View } from '../components/dashboard/Employee360Modal';
import SearchableEmployeeSelect from '../components/SearchableEmployeeSelect';
import DrillModal from '../components/dashboard/DrillModal';
import { SERIES, inr, num, ChartTip } from '../components/dashboard/dashboardUtils';

/* ─── Reports reachable from the dashboard (ids match pages/Report.jsx) ─── */
const DASHBOARD_REPORTS = [
  { id: 'employees', label: 'Employee Details' },
  { id: 'attendanceRegister', label: 'Attendance Register' },
  { id: 'monthlyAttendance', label: 'Monthly Attendance' },
  { id: 'leave', label: 'Leave' },
  { id: 'lateEarly', label: 'Late / Early' },
  { id: 'overtime', label: 'Overtime' },
  { id: 'canteen', label: 'Canteen' },
  { id: 'compensation', label: 'Compensation' },
  { id: 'increment', label: 'Increment' },
  { id: 'bonus', label: 'Bonus' },
  { id: 'pf', label: 'PF' },
  { id: 'esic', label: 'ESIC' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const periodLabel = (p) => (p && /^\d{4}-\d{2}$/.test(p) ? `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(2, 4)}` : p);
const pct = (a, b) => (num(b) ? Math.round((num(a) / num(b)) * 100) : 0);
const axisTick = { fontSize: 11, fill: '#6b7280' };

/* ─── building blocks ─────────────────────────────────────────── */
const Card = ({ title, icon: Icon, right, children, className = '' }) => (
  <section className={`bg-white rounded-2xl border border-gray-200 shadow-sm ${className}`}>
    {title && (
      <header className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-gray-800">
          {Icon && <Icon size={16} className="text-indigo-600" />} {title}
        </h3>
        {right}
      </header>
    )}
    <div className="px-5 pb-5">{children}</div>
  </section>
);

const Kpi = ({ icon: Icon, label, value, sub, tone = 'indigo', onClick }) => {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-600', emerald: 'bg-emerald-50 text-emerald-600', amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600', sky: 'bg-sky-50 text-sky-600', violet: 'bg-violet-50 text-violet-600', slate: 'bg-slate-100 text-slate-600',
  };
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className="group text-left bg-white rounded-2xl border border-gray-200 shadow-sm p-4 flex flex-col gap-2 transition enabled:hover:border-indigo-300 enabled:hover:shadow-md enabled:hover:-translate-y-0.5 disabled:cursor-default">
      <div className="flex items-center justify-between w-full">
        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">{label}</span>
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${tones[tone]}`}><Icon size={16} /></span>
      </div>
      <div className="text-2xl font-extrabold text-gray-900 tabular-nums leading-none">{value}</div>
      {sub && <div className="text-xs text-gray-500 leading-snug">{sub}</div>}
      {onClick && <div className="mt-auto text-[11px] font-semibold text-indigo-600 opacity-0 group-hover:opacity-100 transition flex items-center gap-0.5">View details <ArrowUpRight size={12} /></div>}
    </button>
  );
};

const Meter = ({ value, max }) => (
  <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct(value, max))}%`, background: SERIES[0] }} />
  </div>
);

const PersonRow = ({ onClick, title, sub, right }) => (
  <button type="button" onClick={onClick}
    className="w-full flex items-center gap-3 py-2 px-2 -mx-2 rounded-lg hover:bg-indigo-50/60 text-left transition">
    <span className="w-8 h-8 shrink-0 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
      {(title || '?').trim().charAt(0)}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold text-gray-800 truncate">{title}</span>
      <span className="block text-xs text-gray-500 truncate">{sub}</span>
    </span>
    <span className="text-right shrink-0">{right}</span>
  </button>
);

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   MAIN DASHBOARD
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
// IST calendar date (YYYY-MM-DD), offset in days from today
const istYmd = (offsetDays = 0) => new Date(Date.now() + 5.5 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
const ymdLbl = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
const lastMonthRange = (today) => {
  const [y, m] = today.split('-').map(Number);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, '0');
  return { from: `${py}-${mm}-01`, to: `${py}-${mm}-${last}` };
};

const Dashboard = () => {
  const isEmployeeOnly = useAuthStore((s) => s.isEmployeeOnly);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const isHR = useAuthStore((s) => s.isHR);
  const navigate = useNavigate();

  const [branchId, setBranchIdRaw] = useState(''); // '' = all companies
  const [deptId, setDeptIdRaw] = useState(''); // '' = all departments
  const [employeeId, setEmployeeId] = useState(''); // set → the dashboard becomes this employee's dashboard
  const [filterOpts, setFilterOpts] = useState({ departments: [], employees: [] });
  // Choosing a wider filter clears the narrower ones
  const setBranchId = (v) => { setBranchIdRaw(v); setDeptIdRaw(''); setEmployeeId(''); };
  const setDeptId = (v) => { setDeptIdRaw(v); setEmployeeId(''); };
  // Date range: inputs edit a draft; only "Apply" changes the applied range (empty = default: this month / today)
  const todayYmd = istYmd(0);
  const [range, setRange] = useState({ from: '', to: '' });
  const [draft, setDraft] = useState({ from: '', to: '' });
  const draftError = !draft.from || !draft.to ? 'Choose both From and To dates'
    : draft.from > draft.to ? 'From date must be before To date'
    : draft.to > todayYmd ? 'To date cannot be in the future' : '';
  const draftDirty = draft.from !== range.from || draft.to !== range.to;
  const applyRange = (r = draft) => { setDraft(r); setRange(r); };
  const resetRange = () => applyRange({ from: '', to: '' });
  const presets = [
    { label: 'This month', from: `${todayYmd.slice(0, 8)}01`, to: todayYmd },
    { label: 'Last month', ...lastMonthRange(todayYmd) },
    { label: 'Last 7 days', from: istYmd(-6), to: todayYmd },
    { label: 'Last 90 days', from: istYmd(-89), to: todayYmd },
  ];
  const scopeQs = () => {
    const p = new URLSearchParams();
    if (branchId) p.set('branchId', branchId);
    if (deptId) p.set('departmentId', deptId);
    if (range.from && range.to) { p.set('from', range.from); p.set('to', range.to); }
    return p;
  };
  const [companies, setCompanies] = useState([]);
  const [overview, setOverview] = useState(null);
  const [recruit, setRecruit] = useState({});
  const [people, setPeople] = useState([]);
  const [peopleStatus, setPeopleStatus] = useState('Active');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const firstLoad = useRef(true);

  const [profileId, setProfileId] = useState(null);
  const [drill, setDrill] = useState(null); // { kind, date?, month?, shiftId?, min?, max?, type? }

  // directory controls
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('');
  const [sort, setSort] = useState({ key: 'name', dir: 1 });
  const [page, setPage] = useState(0);
  const PAGE = 25;

  useEffect(() => {
    if (isEmployeeOnly) { navigate('/my-profile', { replace: true }); return; }
    const load = async () => {
      if (firstLoad.current) setLoading(true); else setRefreshing(true);
      setError(null);
      const qs = scopeQs().toString();
      const q = qs ? `?${qs}` : '';
      try {
        const [ov, cs, st] = await Promise.all([
          api.get(`/dashboard/overview${q}`),
          api.get(`/dashboard/company-summary?${new URLSearchParams({ ...(deptId && { departmentId: deptId }), ...(range.to && { date: range.to }) })}`).catch(() => ({ data: [] })),
          api.get('/dashboard/stats').catch(() => ({ data: {} })),
        ]);
        setOverview(ov.data);
        setCompanies(cs.data || []);
        setRecruit(st.data || {});
      } catch (err) {
        if (err?.status === 403 || err?.status === 401) { navigate('/my-profile', { replace: true }); return; }
        setError(err.message || 'Failed to load dashboard');
      } finally {
        setLoading(false); setRefreshing(false); firstLoad.current = false;
      }
    };
    load();
  }, [isEmployeeOnly, navigate, branchId, deptId, range, reloadKey]);

  useEffect(() => {
    if (isEmployeeOnly) return;
    const p = scopeQs();
    p.set('status', peopleStatus);
    api.get(`/dashboard/employees?${p}`).then((r) => setPeople(r.data || [])).catch(() => setPeople([]));
    setPage(0);
  }, [isEmployeeOnly, branchId, deptId, peopleStatus, range, reloadKey]);

  // Department / employee dropdown options for the chosen company (and department)
  useEffect(() => {
    if (isEmployeeOnly) return;
    const qs = scopeQs().toString();
    api.get(`/dashboard/filters${qs ? `?${qs}` : ''}`)
      .then((r) => setFilterOpts(r.data || { departments: [], employees: [] }))
      .catch(() => setFilterOpts({ departments: [], employees: [] }));
  }, [isEmployeeOnly, branchId, deptId]);
  const employeeOptions = useMemo(() => filterOpts.employees.map((x) => ({
    id: x.id, name: x.status === 'Active' ? x.name : `${x.name} (${x.status})`, employee_code: x.code, departmentName: x.department || '',
  })), [filterOpts.employees]);

  const departments = useMemo(() => [...new Set(people.map((p) => p.department).filter(Boolean))].sort(), [people]);
  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = people.filter((p) =>
      (!dept || p.department === dept) &&
      (!s || [p.name, p.code, p.designation, p.phone].some((v) => String(v || '').toLowerCase().includes(s))));
    const numeric = ['salary', 'presentDays', 'otHours'];
    return list.sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      const r = numeric.includes(sort.key) ? num(av) - num(bv) : String(av || '').localeCompare(String(bv || ''));
      return r * sort.dir;
    });
  }, [people, search, dept, sort]);
  useEffect(() => setPage(0), [search, dept, sort]);

  if (isEmployeeOnly) return null;

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600" />
        <p className="text-sm font-medium text-gray-500">Loading dashboard…</p>
      </div>
    );
  }
  if (error || !overview) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center max-w-md mx-auto">
          <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-2" />
          <h3 className="text-base font-bold text-red-800">Failed to load dashboard</h3>
          <p className="text-xs text-red-600 mt-1">{error}</p>
          <button onClick={() => setReloadKey((k) => k + 1)} className="mt-4 px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-xl hover:bg-red-700">Retry</button>
        </div>
      </div>
    );
  }

  const { kpi, pending, month, attendanceTrend, departments: deptRows, companies: companyRows, payrollTrend, headcountFlow, topOvertime, salaryRevisions, upcoming, tenure,
    shiftToday = [], salaryBands = [], monthlyTrends = [], ageBands = [], alerts = {} } = overview;
  const maxAge = Math.max(1, ...ageBands.map((a) => a.count));
  const alertList = [
    { type: 'noSalary', label: 'Salary not set', n: alerts.noSalary },
    { type: 'noBank', label: 'Bank account missing', n: alerts.noBank },
    { type: 'noAadhar', label: 'Aadhaar missing', n: alerts.noAadhar },
    { type: 'noDob', label: 'Date of birth missing', n: alerts.noDob },
    { type: 'noShift', label: 'No shift assigned', n: alerts.noShift },
  ];
  const companyCards = (isAdmin || isHR) && !deptId ? companies : companies.filter((c) => c.activeEmployees > 0);
  const selected = companies.find((c) => String(c.id) === String(branchId));
  const selectedDept = filterOpts.departments.find((d) => String(d.id) === String(deptId));
  const selectedEmp = filterOpts.employees.find((x) => String(x.id) === String(employeeId));
  const scopeTitle = [selected ? selected.name : 'All Companies', selectedDept?.name].filter(Boolean).join(' · ');
  const active = num(kpi.activeEmployees);
  const notPunched = Math.max(0, active - num(kpi.presentToday) - num(kpi.onLeaveToday));
  const pendingTotal = num(pending.leaves) + num(pending.overtime) + num(pending.resignations) + num(pending.advances);
  const workingDays = attendanceTrend.filter((d) => d.present > 0);
  const avgAttendance = workingDays.length ? Math.round(workingDays.reduce((s, d) => s + d.present, 0) / workingDays.length) : 0;
  const lastPayroll = payrollTrend[payrollTrend.length - 1];
  const maxDept = Math.max(1, ...deptRows.map((d) => d.headcount));
  const maxTenure = Math.max(1, ...tenure.map((t) => t.count));
  const todayStr = `${new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' })}, ${fmtDate(new Date())}`;
  const monthName = new Date().toLocaleDateString('en-US', { month: 'long', timeZone: 'Asia/Kolkata' });
  // Labels follow the applied date range (backend echoes it back in overview.period)
  const per = overview.period || {};
  const custom = !!per.custom;
  const rangeLbl = custom ? (per.from === per.to ? ymdLbl(per.from) : `${ymdLbl(per.from)} – ${ymdLbl(per.to)}`) : monthName;
  const inRange = custom ? `in ${rangeLbl}` : `in ${monthName}`;
  const dayWord = !per.asOf || per.asOf === per.today ? 'today' : `on ${ymdLbl(per.asOf)}`;
  const trendTicks = Math.max(0, Math.ceil(attendanceTrend.length / 8) - 1);

  const pageRows = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const SortTh = ({ k, children, right }) => (
    <th className={`px-3 py-2 font-semibold whitespace-nowrap ${right ? 'text-right' : ''}`}>
      <button type="button" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : 1 }))}
        className={`inline-flex items-center gap-1 hover:text-gray-800 ${sort.key === k ? 'text-indigo-700' : ''}`}>
        {children} <ChevronsUpDown size={12} />
      </button>
    </th>
  );

  return (
    <div className="space-y-5 pb-10">
      {/* ── Header ─────────────────────────────────────────────── */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-900 to-indigo-800 text-white p-5 md:p-6 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200">HR Command Center</p>
            <h1 className="text-2xl md:text-3xl font-extrabold mt-1">{selectedEmp ? selectedEmp.name : scopeTitle}</h1>
            <p className="text-sm text-indigo-200 mt-1">
              {todayStr}{custom && <span className="ml-1 px-2 py-0.5 rounded-md bg-white/15 text-white font-semibold">Period {rangeLbl}</span>} · {selectedEmp ? `Employee #${selectedEmp.code} · ${selectedEmp.department || '—'}` : `${active} active employees`}
            </p>
          </div>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="self-start lg:self-center inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-sm font-semibold" title="Refresh">
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* ── Filters: company → department → employee ───────────── */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-3 grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1"><Building2 size={12} /> Company</span>
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1"><Briefcase size={12} /> Department</span>
          <select value={deptId} onChange={(e) => setDeptId(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <option value="">All departments</option>
            {filterOpts.departments.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.headcount})</option>)}
          </select>
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1"><Users size={12} /> Employee</span>
          <SearchableEmployeeSelect employees={employeeOptions} selectedEmployeeId={employeeId}
            onSelect={(emp) => setEmployeeId(emp ? String(emp.id) : '')}
            placeholder={`Search ${employeeOptions.length} employees by name or code…`} searchBy="both" />
        </div>
        <div className="md:col-span-3 border-t border-gray-100 pt-3 flex flex-col lg:flex-row lg:items-end gap-3">
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!draftError) applyRange(); }}>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1"><CalendarDays size={12} /> From</span>
              <input type="date" value={draft.from} max={draft.to || todayYmd} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1"><CalendarDays size={12} /> To</span>
              <input type="date" value={draft.to} min={draft.from || undefined} max={todayYmd} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </label>
            <button type="submit" disabled={!!draftError || !draftDirty}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed">Apply</button>
            {(range.from || draft.from || draft.to) && (
              <button type="button" onClick={resetRange}
                className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">Reset</button>
            )}
          </form>
          <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">
            {presets.map((pr) => {
              const on = range.from === pr.from && range.to === pr.to;
              return (
                <button key={pr.label} type="button" onClick={() => applyRange({ from: pr.from, to: pr.to })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${on ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:bg-indigo-50 hover:text-indigo-700'}`}>
                  {pr.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs lg:basis-full lg:order-last">
            {draftDirty && draftError && (draft.from || draft.to) ? <span className="text-rose-600 font-medium">{draftError}</span>
              : draftDirty && !draftError ? <span className="text-amber-700 font-medium">Dates changed — press Apply to update the dashboard</span>
              : range.from ? <span className="text-gray-500">Showing {ymdLbl(range.from)} – {ymdLbl(range.to)}. “Today” figures use the To date.</span>
              : <span className="text-gray-500">Showing this month (default). Pick From and To dates, then press Apply.</span>}
          </p>
        </div>
      </div>

      {employeeId ? (
        <>
          <div className="sticky top-2 z-30 flex items-center justify-between pointer-events-none">
            <button type="button" onClick={() => setEmployeeId('')} title="Back (Esc)"
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white/95 backdrop-blur text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50">
              <ChevronLeft size={16} /> Back to {selectedDept ? selectedDept.name : 'company'} dashboard
              <kbd className="ml-1 px-1.5 py-0.5 rounded border border-gray-200 bg-gray-50 text-[10px] font-mono text-gray-500">Esc</kbd>
            </button>
          </div>
          <Employee360View key={employeeId} employeeId={employeeId} variant="page" from={range.from} to={range.to} onClose={() => setEmployeeId('')} />
        </>
      ) : (
      <>

      {/* ── Company strip (All companies) ──────────────────────── */}
      {!branchId && companyCards.length > 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {companyCards.map((c) => {
            const cRow = companyRows.find((r) => r.name === c.name);
            const cost = cRow?.salaryCost;
            return (
              <button key={c.id} type="button" onClick={() => setBranchId(String(c.id))}
                className="text-left bg-white rounded-2xl border border-gray-200 p-4 hover:border-indigo-300 hover:shadow-md transition group">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-gray-800 leading-snug line-clamp-2">{c.name}</span>
                  <ArrowUpRight size={14} className="text-gray-300 group-hover:text-indigo-600 shrink-0" />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div><div className="text-xl font-black text-gray-900 tabular-nums">{c.activeEmployees}</div><div className="text-[10px] font-semibold uppercase text-gray-400">Staff</div></div>
                  <div><div className="text-xl font-black text-emerald-600 tabular-nums">{c.presentToday}</div><div className="text-[10px] font-semibold uppercase text-gray-400">Present</div></div>
                  <div><div className="text-base font-bold text-gray-700 tabular-nums mt-0.5">{inr(cost, true)}</div><div className="text-[10px] font-semibold uppercase text-gray-400">Salary/mo</div></div>
                </div>
                <div className="mt-2"><Meter value={c.presentToday} max={c.activeEmployees} /></div>
                <div className="mt-1 text-[11px] text-gray-500">{pct(c.presentToday, c.activeEmployees)}% attendance today</div>
                {cRow && (
                  <div className="mt-2 pt-2 border-t border-gray-100 grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-sm font-bold text-indigo-700 tabular-nums">{inr(cRow.monthEarned, true)}</div>
                      <div className="text-[10px] font-semibold uppercase text-gray-400">{periodLabel(cRow.month)} salary till date</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold text-gray-700 tabular-nums">{cRow.lastPayroll ? inr(cRow.lastPayroll.net, true) : '—'}</div>
                      <div className="text-[10px] font-semibold uppercase text-gray-400">{cRow.lastPayroll ? `${periodLabel(cRow.lastPayroll.period)} paid (net)` : 'No payroll yet'}</div>
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* ── KPIs ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Kpi onClick={() => setDrill({ kind: 'headcount' })} icon={Users} label="Headcount" value={active} sub={`+${kpi.joinedThisMonth} joined · −${kpi.leftThisMonth} left ${inRange}`} />
        <Kpi onClick={() => setDrill({ kind: 'present' })} icon={UserCheck} tone="emerald" label={`Present ${dayWord}`} value={kpi.presentToday} sub={`${pct(kpi.presentToday, active)}% of staff · ${custom ? 'period' : '30-day'} avg ${avgAttendance}`} />
        <Kpi onClick={() => setDrill({ kind: 'onLeave' })} icon={CalendarDays} tone="amber" label={`On leave ${dayWord}`} value={kpi.onLeaveToday} sub={`${month.leaveDays} leave days ${inRange}`} />
        <Kpi onClick={() => setDrill({ kind: 'notPunched' })} icon={UserX} tone="rose" label="Not punched" value={notPunched} sub={`No punch, no leave ${dayWord}`} />
        <Kpi onClick={() => setDrill({ kind: 'salary' })} icon={IndianRupee} tone="sky" label="Salary bill / mo" value={inr(kpi.monthlySalaryCost, true)} sub={`${companyRows[0]?.month ? `${periodLabel(companyRows[0].month)} till date ${inr(companyRows.reduce((t, r) => t + num(r.monthEarned), 0), true)} (est.)` : `Basic ${inr(kpi.monthlyBasicCost, true)}`} · avg ${inr(active ? num(kpi.monthlySalaryCost) / active : 0, true)}`} />
        <Kpi onClick={() => setDrill({ kind: 'overtime' })} icon={Timer} tone="violet" label={`OT ${rangeLbl}`} value={`${num(month.otHours).toLocaleString('en-IN')} h`} sub={`${month.otEmployees} employees approved`} />
        <Kpi onClick={() => setDrill({ kind: 'pending' })} icon={ClipboardList} tone="amber" label="Pending approvals" value={pendingTotal} sub={`Leave ${pending.leaves} · OT ${pending.overtime} · Resign ${pending.resignations}`} />
        <Kpi onClick={() => setDrill({ kind: 'loans' })} icon={Landmark} tone="slate" label="Loans outstanding" value={inr(month.loanOutstanding, true)} sub={`${month.activeLoans} active · EMI ${inr(month.monthlyEmiRecovery, true)}/mo`} />
      </div>

      {/* ── Attendance trend + workforce ───────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card title={`Daily attendance — ${custom ? rangeLbl : 'last 30 days'}`} icon={Activity} className="xl:col-span-2"
          right={<span className="text-xs text-gray-500">Headcount {active}</span>}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} className="cursor-pointer"
                onClick={(st) => { const p = st?.activePayload?.[0]?.payload; if (p) setDrill({ kind: 'present', date: p.date }); }}>
                <defs>
                  <linearGradient id="attFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={SERIES[0]} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={SERIES[0]} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} interval={trendTicks} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} width={40} allowDecimals={false} />
                <Tooltip cursor={{ stroke: '#9ca3af', strokeDasharray: '3 3' }}
                  content={<ChartTip fmt={(v) => `${v} (${pct(v, active)}%)`}
                    extra={(p) => p && <div className="text-gray-500 mt-1">{p.weekday} · on leave {p.onLeave}<div className="text-indigo-600 font-semibold mt-0.5">Click to see who was present</div></div>} />} />
                <Area type="monotone" dataKey="present" name="Present" stroke={SERIES[0]} strokeWidth={2} fill="url(#attFill)"
                  dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Workforce snapshot" icon={Briefcase}>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="rounded-xl bg-gray-50 p-3"><div className="text-[11px] uppercase font-semibold text-gray-500">Avg tenure</div><div className="text-lg font-bold">{kpi.avgTenureYears} yrs</div></div>
            <div className="rounded-xl bg-gray-50 p-3"><div className="text-[11px] uppercase font-semibold text-gray-500">Avg age</div><div className="text-lg font-bold">{kpi.avgAge} yrs</div></div>
            <div className="rounded-xl bg-gray-50 p-3"><div className="text-[11px] uppercase font-semibold text-gray-500">PF members</div><div className="text-lg font-bold">{kpi.pfMembers} <span className="text-xs text-gray-500 font-medium">({pct(kpi.pfMembers, active)}%)</span></div></div>
            <div className="rounded-xl bg-gray-50 p-3"><div className="text-[11px] uppercase font-semibold text-gray-500">ESIC members</div><div className="text-lg font-bold">{kpi.esicMembers} <span className="text-xs text-gray-500 font-medium">({pct(kpi.esicMembers, active)}%)</span></div></div>
          </div>
          <div className="text-[11px] uppercase font-semibold text-gray-500 mb-2">Tenure</div>
          <div className="space-y-2">
            {tenure.map((t) => (
              <div key={t.bucket} className="flex items-center gap-3 text-xs">
                <span className="w-14 text-gray-600">{t.bucket}</span>
                <div className="flex-1"><Meter value={t.count} max={maxTenure} /></div>
                <span className="w-8 text-right font-semibold tabular-nums">{t.count}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
            <span>Male {kpi.male}</span><span>Female {kpi.female}</span>
            <span>Pending joiners {kpi.pendingEmployees}</span>
            <span>Open vacancies {recruit.openVacancies ?? '—'}</span>
          </div>
        </Card>
      </div>

      {/* ── Payroll + headcount flow ───────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card title="Payroll cost by month" icon={IndianRupee}
          right={lastPayroll && <span className="text-xs text-gray-500">Last: {periodLabel(lastPayroll.period)} net {inr(lastPayroll.net, true)} · click a bar</span>}>
          {payrollTrend.length ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={payrollTrend.map((p) => ({ ...p, label: periodLabel(p.period), gross: num(p.gross), net: num(p.net) }))}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                  <CartesianGrid stroke="#eef0f3" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => inr(v, true)} />
                  <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => inr(v)}
                    extra={(p) => p && <div className="text-gray-500 mt-1">{p.employees} employees · OT {inr(p.otAmount, true)} · PF+ESIC {inr(p.statutory, true)}</div>} />} />
                  <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="gross" name="Gross" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={28} className="cursor-pointer" onClick={(d) => setDrill({ kind: 'payroll', month: d.period ?? d.payload?.period })} />
                  <Bar dataKey="net" name="Net paid" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={28} className="cursor-pointer" onClick={(d) => setDrill({ kind: 'payroll', month: d.period ?? d.payload?.period })} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-gray-400 py-16 text-center">No payroll generated yet</p>}
        </Card>

        <Card title={custom ? 'Joiners vs leavers — by month' : 'Joiners vs leavers — 12 months'} icon={TrendingUp} right={<span className="text-xs text-gray-500">click a bar</span>}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={headcountFlow} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={2}>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} interval={1} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
                <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip />} />
                <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="joined" name="Joined" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={20} className="cursor-pointer" onClick={(d) => setDrill({ kind: 'joined', month: d.period ?? d.payload?.period })} />
                <Bar dataKey="left" name="Left" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={20} className="cursor-pointer" onClick={(d) => setDrill({ kind: 'left', month: d.period ?? d.payload?.period })} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* ── Shifts / salary bands / age ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title={`Present ${dayWord} by shift`} icon={Sun} right={<span className="text-xs text-gray-500">click a bar</span>}>
          {shiftToday.length ? (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shiftToday.map((x) => ({ ...x, label: x.shift === 'general' ? 'General' : x.shift.length <= 2 ? `Shift ${x.shift.toUpperCase()}` : x.shift }))} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="#eef0f3" vertical={false} />
                  <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                  <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
                  <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => `${v} present`} />} />
                  <Bar dataKey="present" name="Present" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={44} className="cursor-pointer"
                    label={{ position: 'top', fontSize: 11, fill: '#374151' }}
                    onClick={(d) => setDrill({ kind: 'present', shiftId: (d.shiftId ?? d.payload?.shiftId) || 'none' })} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-gray-400 py-16 text-center">No punches yet today</p>}
        </Card>
        <Card title="Salary bands (per month)" icon={IndianRupee} right={<span className="text-xs text-gray-500">click a bar</span>}>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salaryBands} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="band" tick={{ ...axisTick, fontSize: 10 }} tickLine={false} axisLine={false} interval={0} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
                <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => `${v} employees`} />} />
                <Bar dataKey="count" name="Employees" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={40} className="cursor-pointer"
                  label={{ position: 'top', fontSize: 11, fill: '#374151' }}
                  onClick={(d) => { const b = d.payload || d; setDrill({ kind: 'salary', min: b.min, max: b.max }); }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Age groups" icon={CakeIcon} right={<span className="text-xs text-gray-500">Avg {kpi.avgAge} yrs</span>}>
          <div className="space-y-3 pt-2">
            {ageBands.map((a) => (
              <div key={a.bucket} className="flex items-center gap-3 text-xs">
                <span className="w-16 text-gray-600">{a.bucket}</span>
                <div className="flex-1"><Meter value={a.count} max={maxAge} /></div>
                <span className="w-10 text-right font-semibold tabular-nums">{a.count}</span>
                <span className="w-10 text-right text-gray-400 tabular-nums">{pct(a.count, active)}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* ── OT & leave trend + data alerts ─────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Overtime hours — 6 months" icon={Timer} right={<span className="text-xs text-gray-500">click a bar</span>}>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrends.map((m) => ({ ...m, otHours: num(m.otHours) }))} margin={{ top: 16, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} width={44} />
                <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => `${v} h`}
                  extra={(p) => p && <div className="text-gray-500 mt-1">{p.otEmployees} employees</div>} />} />
                <Bar dataKey="otHours" name="OT hours" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={36} className="cursor-pointer"
                  onClick={(d) => setDrill({ kind: 'overtime', month: d.period ?? d.payload?.period })} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Leave days taken — 6 months" icon={CalendarDays}>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrends} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
                <Tooltip cursor={{ fill: '#f3f4f6' }} content={<ChartTip fmt={(v) => `${v} days`} />} />
                <Bar dataKey="leaveDays" name="Approved leave days" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Data needs attention" icon={ShieldAlert} right={<span className="text-xs text-gray-500">active employees</span>}>
          <div className="divide-y divide-gray-100">
            {alertList.map((a) => (
              <button key={a.type} type="button" disabled={!a.n} onClick={() => setDrill({ kind: 'alert', type: a.type })}
                className="w-full flex items-center justify-between py-2.5 text-sm text-left enabled:hover:bg-gray-50 px-2 -mx-2 rounded-lg disabled:opacity-60">
                <span className="flex items-center gap-2 text-gray-700">
                  <span className={`w-2 h-2 rounded-full ${a.n ? 'bg-rose-500' : 'bg-emerald-500'}`} />{a.label}
                </span>
                <span className={`font-bold tabular-nums ${a.n ? 'text-rose-700' : 'text-emerald-700'}`}>{a.n ? a.n : 'OK'}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* ── Department table ───────────────────────────────────── */}
      <Card title="Departments" icon={Building2} right={<span className="text-xs text-gray-500">{deptRows.length} departments</span>}>
        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500 border-b border-gray-200">
                <th className="px-5 py-2 font-semibold">Department</th>
                <th className="px-3 py-2 font-semibold w-1/4">Headcount</th>
                <th className="px-3 py-2 font-semibold text-right">Present today</th>
                <th className="px-3 py-2 font-semibold text-right">Salary / month</th>
                <th className="px-3 py-2 font-semibold text-right">Avg salary</th>
                <th className="px-5 py-2 font-semibold text-right">OT {rangeLbl}</th>
              </tr>
            </thead>
            <tbody>
              {deptRows.map((d) => (
                <tr key={d.name} className="border-b border-gray-50 hover:bg-gray-50/70 cursor-pointer"
                  onClick={() => { if (d.id) { setDeptId(String(d.id)); window.scrollTo({ top: 0, behavior: 'smooth' }); } }}>
                  <td className="px-5 py-2 font-semibold text-gray-800">{d.name}</td>
                  <td className="px-3 py-2"><div className="flex items-center gap-2"><div className="flex-1"><Meter value={d.headcount} max={maxDept} /></div><span className="w-8 text-right tabular-nums font-semibold">{d.headcount}</span></div></td>
                  <td className="px-3 py-2 text-right tabular-nums">{d.presentToday} <span className="text-gray-400 text-xs">({pct(d.presentToday, d.headcount)}%)</span></td>
                  <td className="px-3 py-2 text-right tabular-nums">{inr(d.salaryCost)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-gray-600">{inr(d.headcount ? num(d.salaryCost) / d.headcount : 0)}</td>
                  <td className="px-5 py-2 text-right tabular-nums">{num(d.otHours) ? `${num(d.otHours)} h` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Lists ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title={`Top overtime — ${rangeLbl}`} icon={Timer}>
          {topOvertime.length ? topOvertime.map((o) => (
            <PersonRow key={o.id} onClick={() => setProfileId(o.id)} title={o.name} sub={`#${o.code} · ${o.department || '—'}`}
              right={<><div className="text-sm font-bold tabular-nums">{num(o.hours)} h</div><div className="text-[11px] text-gray-500">{o.days} days</div></>} />
          )) : <p className="text-sm text-gray-400 py-6 text-center">No approved overtime {custom ? 'in this period' : 'this month'}</p>}
        </Card>
        <Card title="Recent salary increments" icon={TrendingUp}>
          {salaryRevisions.length ? salaryRevisions.map((r) => {
            const d = num(r.total) - num(r.previousTotal);
            return (
              <PersonRow key={r.id} onClick={() => setProfileId(r.employeeId)} title={r.name}
                sub={`#${r.code} · ${r.changeType} · ${periodLabel(r.effectiveFrom)}`}
                right={<><div className={`text-sm font-bold tabular-nums ${d >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{d >= 0 ? '+' : ''}{inr(d)}</div>
                  <div className="text-[11px] text-gray-500 tabular-nums">{inr(r.previousTotal)} → {inr(r.total)}</div></>} />
            );
          }) : <p className="text-sm text-gray-400 py-6 text-center">No revisions yet</p>}
        </Card>
        <Card title="Birthdays & anniversaries — 30 days" icon={Cake}>
          {upcoming.length ? upcoming.map((u) => (
            <PersonRow key={`${u.kind}-${u.id}`} onClick={() => setProfileId(u.id)} title={u.name}
              sub={<span className="inline-flex items-center gap-1">{u.kind === 'Birthday' ? <Cake size={11} /> : <Award size={11} />}{u.kind === 'Birthday' ? `Turns ${u.years}` : `${u.years} yr${u.years > 1 ? 's' : ''} with us`}</span>}
              right={<div className="text-xs font-semibold text-gray-700">{fmtDate(u.on_date)}</div>} />
          )) : <p className="text-sm text-gray-400 py-6 text-center">Nothing in the next 30 days</p>}
        </Card>
      </div>

      {/* ── Month money summary ────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi onClick={() => setDrill({ kind: 'canteen' })} icon={Utensils} tone="slate" label={`Canteen ${rangeLbl}`} value={inr(num(month.canteenEmployeeShare) + num(month.canteenCompanyShare))} sub={`Employees ${inr(month.canteenEmployeeShare)} · Company ${inr(month.canteenCompanyShare)}`} />
        <Kpi onClick={() => setDrill({ kind: 'loans' })} icon={Landmark} tone="slate" label="EMI recovery / mo" value={inr(month.monthlyEmiRecovery)} sub={`${month.activeLoans} active loans`} />
        <Kpi onClick={() => setDrill({ kind: 'vacancies' })} icon={FileText} tone="slate" label="Recruitment" value={recruit.openVacancies ?? '—'} sub={`open vacancies · ${recruit.totalApplications ?? 0} applications`} />
        <Kpi onClick={() => setDrill({ kind: 'resignations' })} icon={ClipboardList} tone="slate" label="Resignations in process" value={pending.resignations} sub={`Advances pending ${pending.advances}`} />
      </div>

      {/* ── Employee directory ─────────────────────────────────── */}
      <Card title="Employees — click any row for full history" icon={Users} className="scroll-mt-4"
        right={<span className="text-xs text-gray-500">{filtered.length} shown</span>}>
        <div id="emp-directory" className="flex flex-col md:flex-row gap-2 mb-3">
          <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 focus-within:border-indigo-400">
            <Search size={16} className="text-gray-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, code, designation, phone…"
              className="flex-1 text-sm focus:outline-none bg-transparent" />
          </div>
          {!deptId && <select value={dept} onChange={(e) => setDept(e.target.value)} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white">
            <option value="">All departments</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>}
          <select value={peopleStatus} onChange={(e) => setPeopleStatus(e.target.value)} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white">
            <option value="Active">Active</option>
            <option value="Pending">Pending</option>
            <option value="Relieved">Relieved</option>
            <option value="All">All statuses</option>
          </select>
        </div>
        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500 border-b border-gray-200">
                <SortTh k="name">Employee</SortTh>
                <SortTh k="department">Department</SortTh>
                <SortTh k="company">Company</SortTh>
                <SortTh k="joiningDate">Joined</SortTh>
                <SortTh k="salary" right>Salary / mo</SortTh>
                <SortTh k="presentDays" right>Present ({custom ? rangeLbl : MONTHS[new Date().getMonth()]})</SortTh>
                <SortTh k="otHours" right>OT hrs</SortTh>
                <th className="px-3 py-2 font-semibold">Today</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((p) => (
                <tr key={p.id} onClick={() => setProfileId(p.id)} className="border-b border-gray-50 hover:bg-indigo-50/50 cursor-pointer">
                  <td className="px-3 py-2">
                    <div className="font-semibold text-gray-800">{p.name}</div>
                    <div className="text-xs text-gray-500">#{p.code} · {p.designation || '—'}</div>
                  </td>
                  <td className="px-3 py-2 text-gray-700">{p.department || '—'}</td>
                  <td className="px-3 py-2 text-gray-500 text-xs max-w-[220px] truncate" title={p.company}>{p.company || '—'}</td>
                  <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{fmtDate(p.joiningDate) || '—'}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(p.salary) ? inr(p.salary) : <span className="text-rose-600 text-xs font-semibold">Not set</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.presentDays}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(p.otHours) || '—'}</td>
                  <td className="px-3 py-2">
                    {p.status !== 'Active' ? <span className="text-xs text-gray-500">{p.status}</span>
                      : p.presentToday ? <span className="text-xs font-semibold text-emerald-700">Present</span>
                        : <span className="text-xs text-gray-400">—</span>}
                  </td>
                </tr>
              ))}
              {!pageRows.length && <tr><td colSpan={8} className="text-center text-gray-400 py-8">No employees match</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 mt-3 text-sm">
            <span className="text-gray-500">Page {page + 1} of {pages}</span>
            <button disabled={!page} onClick={() => setPage((p) => p - 1)} className="p-1.5 rounded-lg border border-gray-200 disabled:opacity-40"><ChevronLeft size={16} /></button>
            <button disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} className="p-1.5 rounded-lg border border-gray-200 disabled:opacity-40"><ChevronRight size={16} /></button>
          </div>
        )}
      </Card>

      {/* ── Reports ────────────────────────────────────────────── */}
      <Card title="Reports" icon={FileText}>
        <div className="flex flex-wrap gap-2">
          {DASHBOARD_REPORTS.map((r) => (
            <button key={r.id} type="button"
              onClick={() => navigate(`/report?report=${r.id}${branchId ? `&branchId=${branchId}` : ''}${deptId ? `&departmentId=${deptId}` : ''}`)}
              className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg hover:bg-indigo-100">
              {r.label}
            </button>
          ))}
        </div>
      </Card>

      </>
      )}

      {drill && <DrillModal query={drill} branchId={branchId} departmentId={deptId} from={range.from} to={range.to} onClose={() => setDrill(null)} onEmployee={setProfileId} />}
      {profileId && <Employee360Modal employeeId={profileId} from={range.from} to={range.to} onClose={() => setProfileId(null)} />}
    </div>
  );
};

export default Dashboard;
