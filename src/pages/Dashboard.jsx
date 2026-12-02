import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Users,
  UserCheck,
  UserX,
  Briefcase,
  CalendarClock,
  CreditCard,
  TrendingUp,
  UserPlus,
  Clock,
  AlertTriangle,
  Loader2,
  LogOut,
  CalendarDays,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  MapPin,
  Building2,
  ClipboardList,
} from 'lucide-react';
import { api } from '../lib/api';
import useAuthStore from '../store/authStore';

/* ─── helpers ─────────────────────────────────────────────────── */
const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

const fmtTime = (d) =>
  d
    ? new Date(d).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

const CHART_COLORS = [
  '#6366f1', '#8b5cf6', '#a78bfa', '#c4b5fd',
  '#818cf8', '#7c3aed', '#5b21b6', '#4f46e5',
  '#4338ca', '#3730a3',
];

const DEPARTMENT_COLORS = [
  '#6366f1', '#10B981', '#F59E0B', '#EF4444', '#3B82F6',
  '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#06B6D4',
];

/* ─── Stat Card ───────────────────────────────────────────────── */
const StatCard = ({ icon: Icon, label, value, trend, trendLabel, color, bgColor }) => (
  <div className="relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300 group cursor-default">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
          {label}
        </p>
        <h3 className="text-3xl font-extrabold text-gray-900 mt-1 tracking-tight">
          {value ?? '0'}
        </h3>
      </div>
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${bgColor} group-hover:scale-110 transition-transform duration-300 shadow-sm`}
      >
        <Icon size={22} className={color} />
      </div>
    </div>

    <div className="mt-3 pt-3 border-t border-gray-100/80 flex items-center justify-between">
      {trend !== undefined && trend !== null ? (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${
              trend >= 0
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                : 'bg-rose-50 text-rose-700 border border-rose-100'
            }`}
          >
            {trend >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
            {trend >= 0 ? '+' : ''}
            {trend}
          </span>
          {trendLabel && (
            <span className="text-xs font-medium text-gray-400">{trendLabel}</span>
          )}
        </div>
      ) : (
        <span className="text-[11px] font-medium text-gray-400">Live Status</span>
      )}
    </div>
  </div>
);

/* ─── Chart Card wrapper ──────────────────────────────────────── */
const ChartCard = ({ title, icon: Icon, children }) => (
  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow duration-300">
    <div className="px-6 pt-5 pb-2 flex items-center gap-2">
      {Icon && <Icon size={18} className="text-indigo-500" />}
      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">
        {title}
      </h3>
    </div>
    <div className="px-4 pb-5">{children}</div>
  </div>
);

/* ─── Activity Item ───────────────────────────────────────────── */
const activityMeta = {
  joining: {
    icon: UserPlus,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
  resignation: {
    icon: LogOut,
    color: 'text-red-600',
    bg: 'bg-red-50',
    border: 'border-red-200',
  },
  leave: {
    icon: CalendarDays,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
  },
};

const ActivityItem = ({ item, isLast }) => {
  const meta = activityMeta[item.type] || activityMeta.joining;
  const IconCmp = meta.icon;
  return (
    <div className="flex gap-3 group">
      {/* Timeline column */}
      <div className="flex flex-col items-center">
        <div
          className={`w-8 h-8 rounded-full ${meta.bg} ${meta.border} border flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform`}
        >
          <IconCmp size={14} className={meta.color} />
        </div>
        {!isLast && <div className="w-px flex-1 bg-gray-200 mt-1" />}
      </div>
      {/* Content */}
      <div className={`pb-5 min-w-0 ${isLast ? '' : ''}`}>
        <p className="text-sm font-semibold text-gray-800 truncate">{item.name}</p>
        <p className="text-xs text-gray-500 mt-0.5 truncate">{item.detail}</p>
        <p className="text-[11px] text-gray-400 mt-1">{fmtDate(item.date)}</p>
      </div>
    </div>
  );
};

/* ─── Event Card ──────────────────────────────────────────────── */
const eventTypeBadge = {
  holiday: { cls: 'bg-red-50 text-red-700 border-red-200', label: 'Holiday' },
  meeting: { cls: 'bg-blue-50 text-blue-700 border-blue-200', label: 'Meeting' },
  event: { cls: 'bg-purple-50 text-purple-700 border-purple-200', label: 'Event' },
};

const EventItem = ({ event }) => {
  const badge = eventTypeBadge[event.type] || eventTypeBadge.event;
  const eventDate = event.date ? new Date(event.date) : null;
  const isValidDate = eventDate && !isNaN(eventDate.getTime());
  const monthLabel = isValidDate ? eventDate.toLocaleDateString('en-IN', { month: 'short' }) : '—';
  const dayLabel = isValidDate ? eventDate.getDate() : '—';
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors group">
      <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex flex-col items-center justify-center shrink-0 group-hover:bg-indigo-100 transition-colors">
        <span className="text-[10px] font-bold text-indigo-400 uppercase leading-none">
          {monthLabel}
        </span>
        <span className="text-sm font-bold text-indigo-700 leading-tight">
          {dayLabel}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold text-gray-800 truncate">{event.title}</p>
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${badge.cls}`}
          >
            {badge.label}
          </span>
        </div>
        {event.description && (
          <p className="text-xs text-gray-500 mt-0.5 truncate">{event.description}</p>
        )}
        <div className="flex items-center gap-3 mt-1 text-[11px] text-gray-400">
          {event.time && (
            <span className="flex items-center gap-1">
              <Clock size={10} /> {event.time}
            </span>
          )}
          {event.location && (
            <span className="flex items-center gap-1">
              <MapPin size={10} /> {event.location}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

/* ─── Custom Tooltip ──────────────────────────────────────────── */
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-lg">
      <p className="text-xs font-bold text-gray-700 mb-1">{label}</p>
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: p.color }}
          />
          <span className="text-gray-600">{p.name}:</span>
          <span className="font-semibold text-gray-900">{p.value}</span>
        </div>
      ))}
    </div>
  );
};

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

/* ─── Company card ────────────────────────────────────────────── */
const CompanyCard = ({ c, selected, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`text-left rounded-2xl border p-4 transition-all ${
      selected ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40' : 'border-gray-100 bg-white hover:shadow-md hover:border-indigo-200'
    }`}
  >
    <div className="flex items-start gap-2">
      <Building2 size={16} className="text-indigo-600 mt-0.5 shrink-0" />
      <span className="text-xs font-bold text-gray-800 leading-snug">{c.name}</span>
    </div>
    <div className="mt-3 flex items-end gap-4">
      <div>
        <div className="text-2xl font-black text-gray-900 leading-none">{c.activeEmployees}</div>
        <div className="text-[10px] font-semibold text-gray-400 uppercase mt-1">Active staff</div>
      </div>
      <div>
        <div className="text-lg font-bold text-emerald-600 leading-none">{c.presentToday}</div>
        <div className="text-[10px] font-semibold text-gray-400 uppercase mt-1">Present today</div>
      </div>
      <div>
        <div className="text-lg font-bold text-rose-600 leading-none">{c.onLeaveToday}</div>
        <div className="text-[10px] font-semibold text-gray-400 uppercase mt-1">On leave</div>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-semibold">
      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Leave pending {c.pendingLeaves}</span>
      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">OT pending {c.pendingOvertime}</span>
      <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700">Resignations {c.pendingResignations}</span>
    </div>
  </button>
);

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   MAIN DASHBOARD
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const Dashboard = () => {
  const user = useAuthStore((state) => state.user);
  const isEmployeeOnly = useAuthStore((state) => state.isEmployeeOnly);
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const isHR = useAuthStore((state) => state.isHR);
  const navigate = useNavigate();

  // Company filter: '' = all companies; otherwise a company_branches id
  const [branchId, setBranchId] = useState('');
  const [companies, setCompanies] = useState([]);
  const firstLoad = useRef(true);
  const [refreshing, setRefreshing] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [stats, setStats] = useState({});
  const [monthlyData, setMonthlyData] = useState([]);
  const [designationData, setDesignationData] = useState([]);
  const [statusData, setStatusData] = useState([]);
  const [departmentData, setDepartmentData] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [upcomingEvents, setUpcomingEvents] = useState([]);

  useEffect(() => {
    if (isEmployeeOnly) {
      navigate('/my-profile', { replace: true });
      return;
    }

    const load = async () => {
      // Full-page spinner only the first time; switching company just refreshes the numbers
      if (firstLoad.current) setLoading(true); else setRefreshing(true);
      setError(null);
      const q = branchId ? `?branchId=${branchId}` : '';
      try {
        const [
          statsRes,
          monthlyRes,
          designationRes,
          statusRes,
          departmentRes,
          activityRes,
          eventsRes,
          companyRes,
        ] = await Promise.all([
          api.get('/dashboard/stats'),
          api.get(`/dashboard/monthly-hiring${q}`),
          api.get(`/dashboard/designation-distribution${q}`),
          api.get(`/dashboard/status-distribution${q}`),
          api.get(`/dashboard/department-distribution${q}`),
          api.get(`/dashboard/recent-activity${q}`),
          api.get('/dashboard/upcoming-events'),
          // Company cards are extra: if this fails the rest of the dashboard still shows
          api.get('/dashboard/company-summary').catch(() => ({ data: [] })),
        ]);
        setCompanies(companyRes.data || []);
        setStats(statsRes.data || {});
        setMonthlyData(monthlyRes.data || []);
        setDesignationData(designationRes.data || []);
        setStatusData(statusRes.data || []);
        setDepartmentData(departmentRes.data || []);
        setRecentActivity(activityRes.data || []);
        setUpcomingEvents(eventsRes.data || []);
      } catch (err) {
        if (err?.status === 403 || err?.status === 401) {
          navigate('/my-profile', { replace: true });
          return;
        }
        console.error('Dashboard fetch error:', err);
        setError(err.message || 'Failed to load dashboard data');
      } finally {
        setLoading(false);
        setRefreshing(false);
        firstLoad.current = false;
      }
    };
    load();
  }, [isEmployeeOnly, navigate, branchId]);

  // Numbers for the KPI cards: all companies from /stats, or the selected company's row
  const selectedCompany = companies.find((c) => String(c.id) === String(branchId));
  const kpi = selectedCompany
    ? {
        ...stats,
        totalEmployees: selectedCompany.totalEmployees,
        activeEmployees: selectedCompany.activeEmployees,
        relievedEmployees: selectedCompany.relievedEmployees,
        pendingLeaves: selectedCompany.pendingLeaves,
        onLeaveToday: selectedCompany.onLeaveToday,
        hiredThisMonth: selectedCompany.hiredThisMonth,
        resignedThisMonth: selectedCompany.resignedThisMonth,
      }
    : stats;
  const allCompaniesNote = selectedCompany ? ' (all companies)' : '';
  // A HOD's summary only counts their departments: hide companies with nobody in them
  const companyCards = isAdmin || isHR ? companies : companies.filter((c) => c.totalEmployees > 0);

  if (isEmployeeOnly) {
    return null;
  }

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  })();

  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600" />
        <p className="text-sm font-medium text-gray-500">Loading Dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center max-w-md mx-auto">
          <AlertTriangle className="w-10 h-10 text-red-500 mx-auto mb-2" />
          <h3 className="text-base font-bold text-red-800">Failed to load Dashboard</h3>
          <p className="text-xs text-red-600 mt-1">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-xl hover:bg-red-700 transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* ── Welcome Banner ──────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-800 p-6 md:p-8 text-white shadow-xl">
        {/* Decorative ambient background glows */}
        <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-white/10 blur-xl" />
        <div className="absolute -bottom-16 -left-12 w-64 h-64 rounded-full bg-purple-500/20 blur-2xl" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-indigo-100 text-xs font-medium mb-3">
              <CalendarDays size={14} className="text-indigo-200" />
              <span>{todayStr}</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {greeting},{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-100 via-purple-100 to-white">
                {user?.name || user?.Name || 'Admin'}
              </span>{' '}
              👋
            </h2>
            <p className="text-indigo-100/90 text-xs md:text-sm mt-2 max-w-xl leading-relaxed">
              Here's a quick overview of your HR operations. Track workforce metrics,
              recruitment pipeline, and upcoming events — all in one place.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto shrink-0">
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3 text-center min-w-[100px]">
              <span className="block text-2xl font-black text-white">{kpi.totalEmployees ?? 0}</span>
              <span className="text-[10px] font-semibold text-indigo-200 uppercase tracking-wider">Total Staff</span>
            </div>
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3 text-center min-w-[100px]">
              <span className="block text-2xl font-black text-emerald-300">{kpi.activeEmployees ?? 0}</span>
              <span className="text-[10px] font-semibold text-indigo-200 uppercase tracking-wider">Active</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Company filter ─────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-sm w-full sm:w-auto">
          <Building2 size={16} className="text-indigo-600 shrink-0" />
          <span className="text-xs font-bold text-gray-500 uppercase shrink-0">Company</span>
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="min-w-0 flex-1 sm:w-80 border-none focus:outline-none text-sm font-semibold text-gray-800 bg-transparent"
            aria-label="Company"
          >
            <option value="">All companies</option>
            {companyCards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {refreshing && (
          <span className="inline-flex items-center gap-1.5 text-xs text-gray-500"><Loader2 size={14} className="animate-spin" /> Updating…</span>
        )}
      </div>

      {/* ── All companies ──────────────────────────────────────── */}
      {companyCards.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {companyCards.map((c) => (
            <CompanyCard
              key={c.id}
              c={c}
              selected={String(c.id) === String(branchId)}
              onClick={() => setBranchId(String(c.id) === String(branchId) ? '' : String(c.id))}
            />
          ))}
        </div>
      )}

      {/* ── KPI Stat Cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-5">
        <StatCard
          icon={Users}
          label="Total Employees"
          value={kpi.totalEmployees}
          trend={kpi.hiredThisMonth}
          trendLabel="joined this month"
          color="text-indigo-600"
          bgColor="bg-indigo-50"
        />
        <StatCard
          icon={UserCheck}
          label="Active Staff"
          value={kpi.activeEmployees}
          color="text-emerald-600"
          bgColor="bg-emerald-50"
        />
        <StatCard
          icon={UserX}
          label="Resigned"
          value={kpi.relievedEmployees}
          trend={kpi.resignedThisMonth}
          trendLabel="this month"
          color="text-red-600"
          bgColor="bg-red-50"
        />
        <StatCard
          icon={Briefcase}
          label={`Open Vacancies${allCompaniesNote}`}
          value={kpi.openVacancies}
          color="text-blue-600"
          bgColor="bg-blue-50"
        />
        <StatCard
          icon={CalendarClock}
          label="Pending Leaves"
          value={kpi.pendingLeaves}
          color="text-amber-600"
          bgColor="bg-amber-50"
        />
        <StatCard
          icon={CalendarDays}
          label="On Leave Today"
          value={kpi.onLeaveToday ?? 0}
          color="text-rose-600"
          bgColor="bg-rose-50"
        />
        <StatCard
          icon={CreditCard}
          label={`Active EMIs${allCompaniesNote}`}
          value={kpi.activeEMIs}
          color="text-violet-600"
          bgColor="bg-violet-50"
        />
      </div>

      {/* ── Reports (Admin/HR): open any report filtered to the selected company ── */}
      {(isAdmin || isHR) && (
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide flex items-center gap-2">
              <ClipboardList size={16} className="text-indigo-600" /> Reports
            </h3>
            <span className="text-xs text-gray-500 truncate">{selectedCompany ? selectedCompany.name : 'All companies'}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {DASHBOARD_REPORTS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate(`/report?report=${r.id}${branchId ? `&branchId=${branchId}` : ''}`)}
                className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg hover:bg-indigo-100"
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Charts Row 1 ───────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Pie — Employee Status */}
        <ChartCard title="Employee Status" icon={Users}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={95}
                  paddingAngle={4}
                  dataKey="value"
                  nameKey="name"
                  label={({ name, percent }) =>
                    `${name} ${(percent * 100).toFixed(0)}%`
                  }
                  labelLine={false}
                >
                  {statusData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#fff',
                    border: '1px solid #e5e7eb',
                    borderRadius: '12px',
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '12px', color: '#6b7280' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* Bar — Monthly Hiring vs Attrition */}
        <ChartCard title="Hiring vs Attrition" icon={TrendingUp}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  verticalAlign="top"
                  align="right"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '12px', paddingBottom: '8px' }}
                />
                <Bar
                  dataKey="hired"
                  name="Hired"
                  fill="#10B981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="left"
                  name="Left"
                  fill="#EF4444"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* ── Charts Row 2 ───────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Department Distribution */}
        <ChartCard title="Department Distribution" icon={Building2}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={departmentData}
                layout="vertical"
                margin={{ left: 20 }}
                barCategoryGap="20%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="department"
                  width={110}
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" name="Employees" radius={[0, 6, 6, 0]} maxBarSize={22}>
                  {departmentData.map((_, i) => (
                    <Cell key={i} fill={DEPARTMENT_COLORS[i % DEPARTMENT_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* Designation Distribution */}
        <ChartCard title="Designation Distribution" icon={UserPlus}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={designationData}
                layout="vertical"
                margin={{ left: 20 }}
                barCategoryGap="20%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="designation"
                  width={120}
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" name="Employees" radius={[0, 6, 6, 0]} maxBarSize={22}>
                  {designationData.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* ── Bottom Row: Activity + Events ──────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Activity */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          <div className="px-6 pt-5 pb-2 flex items-center gap-2">
            <Activity size={18} className="text-indigo-500" />
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">
              Recent Activity
            </h3>
          </div>
          <div className="px-6 pb-5 max-h-80 overflow-y-auto">
            {recentActivity.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">
                No recent activity
              </p>
            ) : (
              recentActivity.map((item, i) => (
                <ActivityItem
                  key={i}
                  item={item}
                  isLast={i === recentActivity.length - 1}
                />
              ))
            )}
          </div>
        </div>

        {/* Upcoming Events */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          <div className="px-6 pt-5 pb-2 flex items-center gap-2">
            <CalendarDays size={18} className="text-indigo-500" />
            <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">
              Upcoming Events
            </h3>
          </div>
          <div className="px-3 pb-4 max-h-80 overflow-y-auto">
            {upcomingEvents.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">
                No upcoming events
              </p>
            ) : (
              upcomingEvents.map((event) => (
                <EventItem key={event.id} event={event} />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;