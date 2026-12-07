import React, { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search, Users, UserCheck, UserMinus, Briefcase, Phone, Mail,
  Calendar, Building2, Hash, Eye, X, RefreshCw, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Pencil,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { fmtDob } from '../lib/dob';
import CanteenQrCard from '../components/CanteenQrCard';
import EmployeeDocumentsPanel from '../components/EmployeeDocumentsPanel';
import useAuthStore from '../store/authStore';
import joiningFormApi from '../features/joining-form/joiningForm.api';

/* ─── helpers ─────────────────────────────────────────────────────── */
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const fmtGender = (g) => {
  if (!g) return '—';
  const trimmed = String(g).trim().toUpperCase();
  if (trimmed === 'M' || trimmed === 'MALE') return 'Male';
  if (trimmed === 'F' || trimmed === 'FEMALE') return 'Female';
  return String(g).trim();
};

const fmtBloodGroup = (bg) => {
  if (!bg) return '—';
  const val = String(bg).trim().toUpperCase();
  // 'UK' means Unknown in source HRMS
  if (val === 'UK' || val === 'UNKNOWN' || val === 'U') return '—';
  // Numeric noise from bad CSV offsets
  if (!isNaN(Number(val))) return '—';
  // Long numbers are likely mislinked data (e.g. Aadhar number in wrong column)
  if (val.length > 10) return '—';
  return bg.trim();
};

const CAT_MAP = {
  EM: 'Employee (EM)',
  WOR: 'Worker (WOR)',
  ST: 'Staff (ST)',
  SO: 'Security Officer (SO)',
  OH: 'Office Helper (OH)',
  SF: 'Staff (SF)',
  SA: 'Staff Admin (SA)',
  SG: 'Security Guard (SG)',
  WC: 'Worker Contract (WC)',
  GARD: 'Gardener (GARD)',
};

const getNameDisplay = (emp) => {
  if (!emp) return '—';
  const name = String(emp.candidateName || '').trim();
  const code = String(emp.employeeCode || emp.biometricEmployeeCode || '').trim();
  const isInvalid = !name || name === code || name.toLowerCase() === 'name' || !isNaN(Number(name));

  if (isInvalid) {
    const constructed = [emp.firstName, emp.middleName, emp.lastName]
      .filter((s) => Boolean(s && String(s).trim()))
      .join(' ')
      .trim();
    if (constructed && constructed !== code && constructed.toLowerCase() !== 'name') {
      return constructed;
    }
  }
  return name || code || '—';
};

const getDeptDisplay = (emp) => {
  if (!emp) return '—';
  if (emp.departmentName) return emp.departmentName;
  if (emp.deptCodeFromCsv) return `Dept ${emp.deptCodeFromCsv}`;
  return '—';
};

const getDesgDisplay = (emp) => {
  if (!emp) return '—';
  if (emp.applyingForPost) return emp.applyingForPost;
  if (emp.desgCodeFromCsv) return `Desg ${emp.desgCodeFromCsv}`;
  return '—';
};

const getSalaryDisplay = (emp) => {
  if (!emp) return '₹0.00';
  const basicVal = emp.basicSalary ? parseFloat(emp.basicSalary) : 0;
  const baseVal = emp.baseSalary ? parseFloat(emp.baseSalary) : 0;
  const finalVal = basicVal > 0 ? basicVal : (baseVal > 0 ? baseVal : 0);
  return finalVal > 0
    ? `₹${finalVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '₹0.00';
};

const statusBadge = (status) => {
  const map = {
    Active: { cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200', label: 'Working' },
    Pending: { cls: 'bg-amber-50  text-amber-700  border border-amber-200', label: 'Resignation Requested' },
    Relieved: { cls: 'bg-red-50    text-red-700    border border-red-200', label: 'Relieved' },
  };
  const { cls = 'bg-gray-100 text-gray-600 border border-gray-200', label = status } = map[status] || {};
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}>
      {label}
    </span>
  );
};

const Avatar = ({ name, src, size = 'md' }) => {
  const initials = (name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const colors = ['bg-violet-500', 'bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-cyan-500', 'bg-indigo-500'];
  const color = colors[(name || '').charCodeAt(0) % colors.length];
  const sz = size === 'lg' ? 'w-14 h-14 text-lg' : 'w-9 h-9 text-sm';
  
  const [imgErr, setImgErr] = useState(false);

  if (src && !imgErr) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setImgErr(true)}
        className={`${sz} rounded-full object-cover border border-white/20 shrink-0`}
      />
    );
  }

  return (
    <div className={`${sz} rounded-full ${color} flex items-center justify-center text-white font-bold shrink-0`}>
      {initials}
    </div>
  );
};

/* ─── Stat Card ────────────────────────────────────────────────────── */
const StatCard = ({ icon: Icon, label, value, color, sub }) => (
  <div className="bg-white rounded-2xl border border-gray-200 p-5 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
    <div className={`w-13 h-13 w-12 h-12 rounded-xl flex items-center justify-center ${color}`}>
      <Icon size={22} className="text-white" />
    </div>
    <div>
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-0.5">{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
    </div>
  </div>
);

/* ─── Weekly off (rest day) ────────────────────────────────────────── */
const WEEK_DAY_OPTIONS = [
  ['SUN', 'Sunday'], ['MON', 'Monday'], ['TUE', 'Tuesday'], ['WED', 'Wednesday'],
  ['THU', 'Thursday'], ['FRI', 'Friday'], ['SAT', 'Saturday'],
];
const weekDayLabel = (code) => (WEEK_DAY_OPTIONS.find(([c]) => c === String(code || '').toUpperCase()) || [])[1];

/** Shows the employee's weekly off; Admin/HR can change it (attendance marks that day as WO) */
const WeeklyOffRow = ({ employee, canEdit, onSaved }) => {
  const current = String(employee.weeklyOffDay || '').toUpperCase();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(current || 'SUN');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setValue(current || 'SUN'); setEditing(false); }, [employee.id, current]);

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/employees/${employee.id}`, { weeklyOffDay: value });
      toast.success(`Weekly off set to ${weekDayLabel(value)}`);
      setEditing(false);
      onSaved?.(value);
    } catch (e) {
      toast.error(e.message || 'Failed to update weekly off');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center justify-between py-3 gap-3">
      <div className="flex items-center gap-2 text-gray-400 min-w-0">
        <Calendar size={13} className="shrink-0" />
        <span className="text-xs font-semibold uppercase tracking-wide truncate">Weekly Off (Rest Day)</span>
      </div>
      {editing ? (
        <div className="flex items-center gap-1.5">
          <select value={value} onChange={(e) => setValue(e.target.value)} disabled={saving}
            className="text-sm border border-gray-300 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500">
            {WEEK_DAY_OPTIONS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
          </select>
          <button onClick={save} disabled={saving}
            className="px-2.5 py-1 text-xs font-bold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button onClick={() => { setValue(current || 'SUN'); setEditing(false); }} disabled={saving}
            className="px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-right">
          <span className="text-sm text-gray-800 font-medium">
            {current ? weekDayLabel(current) || current : <>Sunday <span className="text-xs text-gray-400">(default)</span></>}
          </span>
          {canEdit && (
            <button onClick={() => setEditing(true)} title="Edit weekly off"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 rounded-lg">
              <Pencil size={12} /> Edit
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/* ─── Edit Employee (all details) ───────────────────────────────────── */
const toInputDate = (d) => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
const normGender = (g) => { const v = fmtGender(g); return v === '—' ? '' : v; };
const normBlood = (b) => { const v = fmtBloodGroup(b); return v === '—' ? '' : v; };
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

// Form values from an employee row. Only fields the admin changes are sent on save.
const editValuesOf = (e) => ({
  candidateName: e.candidateName || '',
  fatherName: e.fatherName || '',
  gender: normGender(e.gender),
  dob: toInputDate(e.dob),
  bloodGroup: normBlood(e.bloodGroup),
  maritalStatus: e.maritalStatus || '',
  qualification: e.qualification || '',
  candidatePhone: e.candidatePhone || '',
  candidateEmail: e.candidateEmail || '',
  presentAddress: e.presentAddress || '',
  corrAddress: e.corrAddress || '',
  biometricEmployeeCode: e.biometricEmployeeCode || e.employeeCode || '',
  branchId: e.branchId ? String(e.branchId) : '',
  departmentId: e.departmentId ? String(e.departmentId) : '',
  designationId: e.designationId ? String(e.designationId) : '',
  joiningDate: toInputDate(e.joiningDate),
  confirmDate: toInputDate(e.confirmDate),
  weeklyOffDay: String(e.weeklyOffDay || '').toUpperCase(),
  aadharNo: e.aadharNo || '',
  panNo: e.panNo || '',
  voterIdNo: e.voterIdNo || '',
  rashanCardNo: e.rashanCardNo || '',
  drivingLicenseNo: e.drivingLicenseNo || '',
  enrolmentNumber: e.enrolmentNumber || '',
  payMode: String(e.payMode || '').toUpperCase(),
  bankAccountNo: e.bankAccountNo || '',
  ifscCode: e.ifscCode || '',
  pfFlag: Boolean(e.pfFlag),
  pfNo: e.pfNo || '',
  esicFlag: Boolean(e.esicFlag),
  esicNo: e.esicNo || '',
});

const EDIT_SECTIONS = [
  ['Personal', [
    ['candidateName', 'Full Name', 'text', { required: true }], ['fatherName', "Father's Name"],
    ['gender', 'Gender', 'select', { options: ['Male', 'Female', 'Other'] }], ['dob', 'Date of Birth', 'date'],
    ['bloodGroup', 'Blood Group', 'select', { options: BLOOD_GROUPS }], ['maritalStatus', 'Marital Status', 'select', { options: ['Single', 'Married', 'Divorced', 'Widowed'] }],
    ['qualification', 'Qualification'],
  ]],
  ['Contact', [
    ['candidatePhone', 'Phone'], ['candidateEmail', 'Email', 'email'],
    ['presentAddress', 'Present Address', 'textarea'], ['corrAddress', 'Correspondence Address', 'textarea'],
  ]],
  ['Job', [
    ['biometricEmployeeCode', 'Employee Code', 'text', { required: true, hint: 'Must match the biometric (BioTime) code' }],
    ['branchId', 'Company Branch', 'select', { list: 'branches' }],
    ['departmentId', 'Department', 'select', { list: 'departments' }],
    ['designationId', 'Designation', 'select', { list: 'designations' }],
    ['joiningDate', 'Date of Joining', 'date', { required: true }], ['confirmDate', 'Confirmation Date', 'date'],
    ['weeklyOffDay', 'Weekly Off (Rest Day)', 'select', { options: WEEK_DAY_OPTIONS }],
  ]],
  ['ID Documents', [
    ['aadharNo', 'Aadhar No.'], ['panNo', 'PAN No.'], ['voterIdNo', 'Voter ID No.'],
    ['rashanCardNo', 'Ration Card No.'], ['drivingLicenseNo', 'Driving License No.'], ['enrolmentNumber', 'Enrolment No.'],
  ]],
  ['Bank, PF & ESIC', [
    ['payMode', 'Pay Mode', 'select', { options: ['BANK', 'CASH'] }], ['bankAccountNo', 'Bank Account No.'], ['ifscCode', 'IFSC Code'],
    ['pfFlag', 'PF applicable', 'checkbox'], ['pfNo', 'PF No. / UAN'],
    ['esicFlag', 'ESIC applicable', 'checkbox'], ['esicNo', 'ESIC No.'],
  ]],
];

const EditEmployeeModal = ({ employee, onClose, onSaved }) => {
  const initial = React.useMemo(() => editValuesOf(employee), [employee]);
  const [v, setV] = useState(initial);
  const [lists, setLists] = useState({ branches: [], departments: [], designations: [] });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get('/company-branches').catch(() => ({ data: [] })),
      api.get('/departments').catch(() => ({ data: [] })),
      api.get('/designations').catch(() => ({ data: [] })),
    ]).then(([b, d, g]) => {
      const opts = (res) => (Array.isArray(res?.data) ? res.data : []).map((x) => [String(x.id), x.name]).sort((a, c) => String(a[1]).localeCompare(String(c[1])));
      setLists({ branches: opts(b), departments: opts(d), designations: opts(g) });
    });
  }, []);

  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const changed = Object.keys(v).filter((k) => v[k] !== initial[k]);

  const save = async () => {
    if (!v.candidateName.trim()) return toast.error('Full name is required');
    if (!v.biometricEmployeeCode.trim()) return toast.error('Employee code is required');
    if (!v.joiningDate) return toast.error('Date of joining is required');
    if (changed.length === 0) return onClose();
    if (changed.includes('biometricEmployeeCode') && !window.confirm(
      `Change employee code from ${initial.biometricEmployeeCode} to ${v.biometricEmployeeCode}?\n\nAttendance is matched by this code, so it must be the same as in BioTime.`
    )) return;
    const payload = {};
    for (const k of changed) payload[k] = typeof v[k] === 'string' ? v[k].trim() : v[k];
    setSaving(true);
    try {
      const res = await api.patch(`/employees/${employee.id}`, payload);
      toast.success(`Employee details updated (${changed.length} field${changed.length > 1 ? 's' : ''})`);
      if (res?.warning) toast(res.warning, { icon: '⚠️' });
      onSaved?.();
      onClose();
    } catch (e) {
      toast.error(e.message || 'Failed to update employee');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = (k) => `w-full border rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${v[k] !== initial[k] ? 'border-amber-400 bg-amber-50' : 'border-gray-300 bg-white'}`;

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-2 sm:p-4 bg-gray-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl border border-gray-100 overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-gray-900">Edit Employee — {employee.candidateName}</h3>
            <p className="text-xs text-gray-500">Changed fields are highlighted. Salary is changed in Salary Management; status through Resignation.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 p-1" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 min-h-0 space-y-6">
          {EDIT_SECTIONS.map(([title, fields]) => (
            <div key={title}>
              <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-wide mb-3">{title}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                {fields.map(([k, label, type = 'text', opt = {}]) => (
                  <label key={k} className={`block ${type === 'textarea' ? 'sm:col-span-2' : ''}`}>
                    {type === 'checkbox' ? (
                      <span className="flex items-center gap-2 text-sm text-gray-700 mt-5">
                        <input type="checkbox" checked={Boolean(v[k])} onChange={(e) => set(k, e.target.checked)} /> {label}
                      </span>
                    ) : (
                      <>
                        <span className="block text-xs font-semibold text-gray-600 mb-1">{label}{opt.required && <span className="text-red-500"> *</span>}</span>
                        {type === 'select' ? (
                          <select value={v[k]} onChange={(e) => set(k, e.target.value)} className={inputCls(k)}>
                            <option value="">— Select —</option>
                            {(opt.list ? lists[opt.list] : (opt.options || []).map((o) => (Array.isArray(o) ? o : [o, o]))).map(([val, text]) => (
                              <option key={val} value={val}>{text}</option>
                            ))}
                            {/* keep a value that is not in the list (e.g. old data) visible */}
                            {v[k] && !(opt.list ? lists[opt.list] : (opt.options || []).map((o) => (Array.isArray(o) ? o : [o, o]))).some(([val]) => val === v[k]) && (
                              <option value={v[k]}>{v[k]}</option>
                            )}
                          </select>
                        ) : type === 'textarea' ? (
                          <textarea rows={2} value={v[k]} onChange={(e) => set(k, e.target.value)} className={inputCls(k)} />
                        ) : (
                          <input type={type} value={v[k]} onChange={(e) => set(k, e.target.value)} className={inputCls(k)} />
                        )}
                        {opt.hint && <span className="block text-[11px] text-gray-400 mt-0.5">{opt.hint}</span>}
                      </>
                    )}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="px-5 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-gray-500">{changed.length ? `${changed.length} field(s) changed` : 'No changes yet'}</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-xl">Cancel</button>
            <button onClick={save} disabled={saving || changed.length === 0}
              className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ─── Detail Modal ─────────────────────────────────────────────────── */
const DetailModal = ({ employee, onClose, onUpdated, onRefresh }) => {
  const canManageDocs = useAuthStore((st) => st.isAdmin || st.isHR);
  const [tab, setTab] = useState('details');
  const [editOpen, setEditOpen] = useState(false);
  if (!employee) return null;

  const empCode = employee.employeeCode || employee.biometricEmployeeCode || '—';

  const fields = [
    { label: 'Employee Code', value: empCode, icon: Hash },
    { label: 'Full Name', value: getNameDisplay(employee), icon: Users },
    { label: 'Father\'s Name', value: employee.fatherName, icon: Users },
    { label: 'Gender', value: fmtGender(employee.gender), icon: null },
    { label: 'Blood Group', value: fmtBloodGroup(employee.bloodGroup), icon: null },
    { label: 'Date of Birth', value: fmtDob(employee.dob), icon: Calendar },
    { label: 'Marital Status', value: employee.maritalStatus || '—', icon: null },
    { label: 'Qualification', value: employee.qualification, icon: Briefcase },
    { label: 'Company Branch', value: employee.branchName ? `${employee.branchName}${employee.branchAddress ? ` (${employee.branchAddress})` : ''}` : '—', icon: Building2 },
    { label: 'Department', value: getDeptDisplay(employee), icon: Building2 },
    { label: 'Dept Code (CSV)', value: employee.deptCodeFromCsv, icon: Hash },
    { label: 'Designation', value: getDesgDisplay(employee), icon: Briefcase },
    { label: 'Desg Code (CSV)', value: employee.desgCodeFromCsv, icon: Hash },
    { label: 'Category', value: employee.catCodeFromCsv ? (CAT_MAP[employee.catCodeFromCsv] || employee.catCodeFromCsv) : '—', icon: Hash },
    { label: 'Grade Code (CSV)', value: employee.gradeCodeFromCsv, icon: Hash },
    { label: 'Site Code (CSV)', value: employee.siteCodeFromCsv, icon: Hash },
    { label: 'Division Code (CSV)', value: employee.divisionCodeFromCsv, icon: Hash },
    { label: 'Shift Code (CSV)', value: employee.shiftCodeFromCsv, icon: Hash },
    { label: 'Bank Code (CSV)', value: employee.bankCodeFromCsv, icon: Hash },
    { label: 'Phone', value: employee.candidatePhone, icon: Phone },
    { label: 'Email', value: employee.candidateEmail, icon: Mail },
    { label: 'Present Address', value: employee.presentAddress, icon: null },
    { label: 'Correspondence Address', value: employee.corrAddress, icon: null },
    { label: 'Aadhar No.', value: employee.aadharNo, icon: Hash },
    { label: 'PAN No.', value: employee.panNo, icon: Hash },
    { label: 'Voter ID No.', value: employee.voterIdNo, icon: Hash },
    { label: 'Ration Card No.', value: employee.rashanCardNo, icon: Hash },
    { label: 'Driving License No.', value: employee.drivingLicenseNo, icon: Hash },
    { label: 'Enrolment No.', value: employee.enrolmentNumber, icon: Hash },
    { label: 'Date of Joining', value: fmtDate(employee.joiningDate), icon: Calendar },
    { label: 'Confirmation Date', value: fmtDate(employee.confirmDate), icon: Calendar },
    { label: 'Left Date', value: fmtDate(employee.leftDate), icon: Calendar },
    { label: 'Basic Salary', value: getSalaryDisplay(employee), icon: null },
    { label: 'Pay Mode', value: employee.payMode, icon: null },
    { label: 'Bank Account No.', value: employee.bankAccountNo, icon: Hash },
    { label: 'IFSC Code', value: employee.ifscCode, icon: Hash },
    { label: 'PF No. / UAN', value: employee.pfNo, icon: Hash },
    { label: 'ESIC No.', value: employee.esicNo, icon: Hash },
    { label: 'Status', value: employee.status, icon: UserCheck, isStatus: true },
    { label: 'Joining Remark', value: employee.joiningRemark, icon: null },
  ];

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-gray-100 overflow-hidden"
        style={{ animation: 'modalIn .2s ease' }}
      >
        {/* Modal header */}
        <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Avatar name={getNameDisplay(employee)} src={employee.candidatePhoto} size="lg" />
            <div>
              <h3 className="text-white font-bold text-base leading-tight">{getNameDisplay(employee)}</h3>
              <p className="text-indigo-200 text-xs mt-0.5">{empCode}</p>
              <div className="mt-1">{statusBadge(employee.status)}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canManageDocs && (
              <button
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-700 bg-white rounded-lg hover:bg-indigo-50"
              >
                <Pencil size={13} /> Edit Details
              </button>
            )}
            <button
              onClick={onClose}
              className="text-white/70 hover:text-white transition-colors rounded-lg hover:bg-white/10 p-1"
            >
              <X size={20} />
            </button>
          </div>
        </div>
        {editOpen && (
          <EditEmployeeModal employee={employee} onClose={() => setEditOpen(false)} onSaved={() => onRefresh?.(employee.id)} />
        )}

        {canManageDocs && (
          <div className="flex border-b border-gray-200 bg-white">
            {[['details', 'Details'], ['documents', 'Documents']].map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`flex-1 py-3 text-sm font-semibold border-b-2 transition-colors ${tab === k ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
              >{label}</button>
            ))}
          </div>
        )}

        {/* Modal body */}
        <div className="p-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
          {canManageDocs && tab === 'documents' ? (
            <div>
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Employee Documents (uploaded by employee / HR)</h4>
              <EmployeeDocumentsPanel mode="hr" employeeId={employee.id} />
            </div>
          ) : (<>
          <div className="grid grid-cols-1 gap-0 divide-y divide-gray-100">
            <WeeklyOffRow
              employee={employee}
              canEdit={canManageDocs}
              onSaved={(day) => onUpdated?.({ ...employee, weeklyOffDay: day })}
            />
            {fields.map(({ label, value, icon: Icon, isStatus }) => (
              <div key={label} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-2 text-gray-400 min-w-0">
                  {Icon && <Icon size={13} className="shrink-0" />}
                  <span className="text-xs font-semibold uppercase tracking-wide truncate">{label}</span>
                </div>
                <div className="text-right ml-4 max-w-[55%]">
                  {isStatus ? statusBadge(value) : (
                    <span className="text-sm text-gray-800 font-medium break-words">{value || '—'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Uploaded Documents */}
          <div className="mt-6 pt-6 border-t border-gray-150">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Employee Documents</h4>
            <div className="grid grid-cols-1 gap-2">
              {[
                { label: 'Passport Photo', value: employee.candidatePhoto },
                { label: 'Resume', value: employee.candidateResume },
                { label: 'Experience Letter', value: employee.experienceLetter },
                { label: 'Salary Slip', value: employee.salarySlip },
                { label: 'Relieving Letter', value: employee.relievingLetter },
                { label: 'Bank Statement', value: employee.bankStatement },
              ].map(({ label, value }) => (
                <div key={label} className="flex items-center justify-between p-2 rounded-lg border border-gray-100 bg-gray-50 text-xs">
                  <span className="font-semibold text-gray-600">{label}</span>
                  {value ? (
                    <a
                      href={value}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 hover:text-indigo-855 font-bold hover:underline"
                    >
                      View Document
                    </a>
                  ) : (
                    <span className="text-gray-400">Not provided</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Canteen QR Code for HR access (signed, drawn locally) */}
          <div className="mt-6 pt-6 border-t border-gray-150 flex flex-col items-center">
            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">Employee Canteen QR Code</h4>
            <CanteenQrCard employeeCode={employee.employeeCode} subtitle={employee.applyingForPost || 'Employee'} />
          </div>
          </>)}
        </div>

        {/* Modal footer */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ─── Main Component ───────────────────────────────────────────────── */
const LIMIT = 15;

const TAB_CONFIG = [
  { key: 'Active', label: 'Working', statusFilter: 'Active' },
  { key: 'Pending', label: 'Resignation Requested', statusFilter: 'Pending' },
  { key: 'Relieved', label: 'Relieved', statusFilter: 'Relieved' },
];

const Employee = () => {
  // Direct joining forms submitted but not yet completed by HR (not employees yet)
  const [pendingJoinings, setPendingJoinings] = useState([]);
  useEffect(() => {
    joiningFormApi.directList()
      .then((rows) => setPendingJoinings((rows || []).filter((r) => r.stage === 'Verified')))
      .catch(() => {});
  }, []);
  const [activeTab, setActiveTab] = useState('Active');
  const [searchTerm, setSearchTerm] = useState('');
  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState('All');
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState({ Active: 0, Pending: 0, Relieved: 0 });
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const isFirstRun = React.useRef(true);

  // Fetch company branches for dropdown filter
  useEffect(() => {
    api.get('/company-branches').then(res => {
      const list = res.data || [];
      setCompanies(list);
    }).catch(err => {
      console.error("Failed to load company branches", err);
    });
  }, []);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const res = await api.get(`/employees?status=${activeTab}`);
      let list = res.data || [];

      if (selectedCompany && selectedCompany !== 'All') {
        list = list.filter(e => String(e.branchId) === String(selectedCompany) || e.branchName === selectedCompany);
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        list = list.filter(e =>
          (e.candidateName || '').toLowerCase().includes(q) ||
          (e.employeeCode || e.biometricEmployeeCode || '').toLowerCase().includes(q) ||
          (e.candidatePhone || '').toLowerCase().includes(q) ||
          (e.candidateEmail || '').toLowerCase().includes(q) ||
          (e.applyingForPost || '').toLowerCase().includes(q) ||
          (e.departmentName || '').toLowerCase().includes(q) ||
          (e.branchName || '').toLowerCase().includes(q) ||
          (e.deptCodeFromCsv || '').toLowerCase().includes(q) ||
          (e.desgCodeFromCsv || '').toLowerCase().includes(q) ||
          (e.fatherName || '').toLowerCase().includes(q) ||
          (e.panNo || '').toLowerCase().includes(q) ||
          (e.aadharNo || '').toLowerCase().includes(q) ||
          (e.pfNo || '').toLowerCase().includes(q)
        );
      }

      if (list.length === 0) {
        toast.error('No employee records available to export.');
        return;
      }

      const headers = [
        'Employee Code', 'Full Name', "Father's Name", 'Gender', 'Blood Group', 'Date of Birth',
        'Marital Status', 'Qualification', 'Branch Name', 'Branch Address', 'Department', 'Dept Code (CSV)',
        'Designation', 'Desg Code (CSV)', 'Category', 'Grade Code', 'Site Code', 'Division Code',
        'Shift Code', 'Bank Code', 'Phone', 'Email', 'Present Address', 'Correspondence Address',
        'Aadhar No', 'PAN No', 'Voter ID No', 'Ration Card No', 'Driving License No', 'Enrolment No',
        'Date of Joining', 'Confirmation Date', 'Left Date', 'Basic Salary', 'Pay Mode',
        'Bank Account No', 'IFSC Code', 'PF No / UAN', 'ESIC No', 'Status', 'Joining Remark'
      ];

      const escapeCell = (val) => {
        if (val === null || val === undefined) return '""';
        const str = String(val).replace(/"/g, '""');
        return `"${str}"`;
      };

      const rowsCsv = [headers.map(escapeCell).join(',')];

      list.forEach(emp => {
        const code = emp.employeeCode || emp.biometricEmployeeCode || '—';
        const name = getNameDisplay(emp);
        const fName = emp.fatherName || '—';
        const gender = fmtGender(emp.gender);
        const blood = fmtBloodGroup(emp.bloodGroup);
        const dob = fmtDob(emp.dob);
        const marital = emp.maritalStatus || '—';
        const qual = emp.qualification || '—';
        const branch = emp.branchName || '—';
        const branchAddr = emp.branchAddress || '—';
        const dept = getDeptDisplay(emp);
        const deptCsv = emp.deptCodeFromCsv || '—';
        const desg = getDesgDisplay(emp);
        const desgCsv = emp.desgCodeFromCsv || '—';
        const cat = emp.catCodeFromCsv ? (CAT_MAP[emp.catCodeFromCsv] || emp.catCodeFromCsv) : '—';
        const grade = emp.gradeCodeFromCsv || '—';
        const site = emp.siteCodeFromCsv || '—';
        const div = emp.divisionCodeFromCsv || '—';
        const shift = emp.shiftCodeFromCsv || '—';
        const bankCode = emp.bankCodeFromCsv || '—';
        const phone = emp.candidatePhone || '—';
        const email = emp.candidateEmail || '—';
        const pAddr = emp.presentAddress || '—';
        const cAddr = emp.corrAddress || '—';
        const aadhar = emp.aadharNo || '—';
        const pan = emp.panNo || '—';
        const voter = emp.voterIdNo || '—';
        const ration = emp.rashanCardNo || '—';
        const dl = emp.drivingLicenseNo || '—';
        const enrolment = emp.enrolmentNumber || '—';
        const doj = fmtDate(emp.joiningDate);
        const doc = fmtDate(emp.confirmDate);
        const dol = fmtDate(emp.leftDate);
        const sal = getSalaryDisplay(emp);
        const payMode = emp.payMode || '—';
        const bankAcc = emp.bankAccountNo || '—';
        const ifsc = emp.ifscCode || '—';
        const pf = emp.pfNo || '—';
        const esic = emp.esicNo || '—';
        const status = emp.status || '—';
        const remark = emp.joiningRemark || '—';

        rowsCsv.push([
          code, name, fName, gender, blood, dob,
          marital, qual, branch, branchAddr, dept, deptCsv,
          desg, desgCsv, cat, grade, site, div,
          shift, bankCode, phone, email, pAddr, cAddr,
          aadhar, pan, voter, ration, dl, enrolment,
          doj, doc, dol, sal, payMode,
          bankAcc, ifsc, pf, esic, status, remark
        ].map(escapeCell).join(','));
      });

      const bom = '\uFEFF';
      const blob = new Blob([bom + rowsCsv.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Employee_Database_${activeTab}_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${list.length} employee records to Excel!`);
    } catch (err) {
      console.error('Export Excel error:', err);
      toast.error('Failed to export employee data.');
    } finally {
      setExporting(false);
    }
  };

  /* fetch counts for all statuses once */
  const fetchStats = useCallback(async () => {
    try {
      const res = await api.get('/employees');
      const all = res.data || [];
      setStats({
        Active: all.filter(e => e.status === 'Active').length,
        Pending: all.filter(e => e.status === 'Pending').length,
        Relieved: all.filter(e => e.status === 'Relieved').length,
      });
    } catch (_) { }
  }, []);

  /* fetch + filter for the current tab */
  const fetchList = useCallback(async (pg = 1, tab = activeTab, search = searchTerm, company = selectedCompany) => {
    setLoading(true);
    try {
      const res = await api.get(`/employees?status=${tab}`);
      let list = res.data || [];

      if (company && company !== 'All') {
        list = list.filter(e => String(e.branchId) === String(company) || e.branchName === company);
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        list = list.filter(e =>
          (e.candidateName || '').toLowerCase().includes(q) ||
          (e.employeeCode || e.biometricEmployeeCode || '').toLowerCase().includes(q) ||
          (e.candidatePhone || '').toLowerCase().includes(q) ||
          (e.candidateEmail || '').toLowerCase().includes(q) ||
          (e.applyingForPost || '').toLowerCase().includes(q) ||
          (e.departmentName || '').toLowerCase().includes(q) ||
          (e.branchName || '').toLowerCase().includes(q) ||
          (e.deptCodeFromCsv || '').toLowerCase().includes(q) ||
          (e.desgCodeFromCsv || '').toLowerCase().includes(q) ||
          (e.fatherName || '').toLowerCase().includes(q) ||
          (e.panNo || '').toLowerCase().includes(q) ||
          (e.aadharNo || '').toLowerCase().includes(q) ||
          (e.pfNo || '').toLowerCase().includes(q)
        );
      }

      setTotalCount(list.length);
      setTotalPages(Math.max(1, Math.ceil(list.length / LIMIT)));
      const start = (pg - 1) * LIMIT;
      setRows(list.slice(start, start + LIMIT));
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, searchTerm, selectedCompany]);

  useEffect(() => {
    setPage(1);
    fetchList(1, activeTab, searchTerm, selectedCompany);
    fetchStats();
  }, [activeTab, selectedCompany]);

  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }
    const t = setTimeout(() => { setPage(1); fetchList(1, activeTab, searchTerm, selectedCompany); }, 350);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const goPage = (p) => {
    if (p < 1 || p > totalPages) return;
    setPage(p);
    fetchList(p, activeTab, searchTerm, selectedCompany);
  };

  return (
    <div className="space-y-5 p-6 max-w-[1400px] mx-auto">

      {/* ── Header ─────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Users size={22} className="text-indigo-600" /> Employees
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage and view all company employees</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportExcel}
            disabled={exporting}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download size={15} className={exporting ? 'animate-bounce' : ''} />
            <span>{exporting ? 'Exporting...' : 'Export Excel'}</span>
          </button>
          <button
            onClick={() => { fetchList(page, activeTab, searchTerm, selectedCompany); fetchStats(); }}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-gray-600 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 shadow-sm transition-colors cursor-pointer"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {pendingJoinings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <b>{pendingJoinings.length} new joining form{pendingJoinings.length > 1 ? 's' : ''} submitted — HR verification pending.</b>{' '}
          They will appear in this list after HR clicks <b>Complete Joining</b> (Joining page):{' '}
          {pendingJoinings.map((r) => r.candidateName).join(', ')}
        </div>
      )}

      {/* ── Stats — only Working + Resignation Requested ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          icon={UserCheck}
          label="Working"
          value={stats.Active}
          color="bg-emerald-500"
          sub="Currently active employees"
        />
        <StatCard
          icon={UserMinus}
          label="Resignation Requested"
          value={stats.Pending}
          color="bg-amber-500"
          sub="Pending resignation approvals"
        />
      </div>

      {/* ── Table card ─────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-gray-200">
          {/* Tabs + Company Dropdown Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <nav className="flex gap-1 bg-gray-100 p-1 rounded-xl">
              {TAB_CONFIG.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${activeTab === key
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                    }`}
                >
                  {label}
                  <span className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${activeTab === key ? 'bg-indigo-100 text-indigo-600' : 'bg-gray-200 text-gray-500'
                    }`}>
                    {stats[key]}
                  </span>
                </button>
              ))}
            </nav>

            {/* Company Dropdown Filter */}
            <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
              <span className="text-xs font-semibold text-gray-500 pl-2">Company:</span>
              <select
                value={selectedCompany}
                onChange={(e) => setSelectedCompany(e.target.value)}
                className="bg-white border border-gray-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-700 shadow-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer max-w-[210px] truncate"
              >
                <option value="All">All Companies</option>
                {companies.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Search */}
          <div className="relative w-full sm:w-72">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search name, code, phone, dept…"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 h-9 rounded-lg border border-gray-300 bg-gray-50 text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-indigo-500 focus:bg-white transition-colors"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                <th className="px-5 py-3 text-left">Employee</th>
                <th className="px-5 py-3 text-left">Code</th>
                <th className="px-5 py-3 text-left">Department</th>
                <th className="px-5 py-3 text-left">Designation</th>
                <th className="px-5 py-3 text-left">Phone</th>
                <th className="px-5 py-3 text-left">Email</th>
                <th className="px-5 py-3 text-left">Joined</th>
                <th className="px-5 py-3 text-center">Status</th>
                <th className="px-5 py-3 text-center">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-12"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-20"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-36"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
                    <td className="px-5 py-4"><div className="h-4 bg-gray-200 rounded w-12"></div></td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-5 py-16 text-center">
                    <div className="flex flex-col items-center gap-2 text-gray-400">
                      <Users size={32} className="opacity-30" />
                      <span className="text-sm font-semibold">
                        {searchTerm
                          ? 'No employees match your search.'
                          : `No ${TAB_CONFIG.find(t => t.key === activeTab)?.label.toLowerCase()} employees found.`}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map(emp => (
                  <tr key={emp.id} className="hover:bg-indigo-50/30 transition-colors group">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={getNameDisplay(emp)} src={emp.candidatePhoto} />
                        <span className="font-semibold text-gray-900">{getNameDisplay(emp)}</span>
                      </div>
                    </td>
                    <td className="px-1 py-1">
                      <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md">
                        {emp.employeeCode || emp.biometricEmployeeCode}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-gray-600">{getDeptDisplay(emp)}</td>
                    <td className="px-5 py-3.5 text-gray-600">{getDesgDisplay(emp)}</td>
                    <td className="px-5 py-3.5 text-gray-600 font-mono text-xs">{emp.candidatePhone}</td>
                    <td className="px-5 py-3.5 text-gray-500 text-xs max-w-[160px] truncate" title={emp.candidateEmail}>
                      {emp.candidateEmail || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-gray-500 text-xs whitespace-nowrap">{fmtDate(emp.joiningDate)}</td>
                    <td className="px-5 py-3.5 text-center">{statusBadge(emp.status)}</td>
                    <td className="px-5 py-3.5 text-center">
                      <button
                        onClick={() => setSelected(emp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-500 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50 transition-colors text-xs font-semibold"
                      >
                        <Eye size={13} /> View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!loading && totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-gray-200 bg-gray-50/50">
            <p className="text-xs text-gray-500">
              Showing{' '}
              <span className="font-semibold text-gray-700">{(page - 1) * LIMIT + 1}–{Math.min(page * LIMIT, totalCount)}</span>
              {' '}of{' '}
              <span className="font-semibold text-gray-700">{totalCount}</span> employees
            </p>
            <div className="flex items-center gap-1">
              <button onClick={() => goPage(page - 1)} disabled={page === 1} className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:text-gray-700 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <ChevronLeft size={16} />
              </button>
              {[...Array(Math.min(5, totalPages))].map((_, i) => {
                let p;
                if (totalPages <= 5) p = i + 1;
                else if (page <= 3) p = i + 1;
                else if (page >= totalPages - 2) p = totalPages - 4 + i;
                else p = page - 2 + i;
                return (
                  <button
                    key={p}
                    onClick={() => goPage(p)}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${page === p ? 'bg-indigo-600 text-white shadow-sm' : 'border border-gray-200 text-gray-600 hover:bg-white'
                      }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button onClick={() => goPage(page + 1)} disabled={page === totalPages} className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:text-gray-700 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Row count (no pagination) */}
        {!loading && totalPages <= 1 && rows.length > 0 && (
          <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/50">
            <p className="text-xs text-gray-400">{totalCount} employee{totalCount !== 1 ? 's' : ''} found</p>
          </div>
        )}
      </div>

      {/* Detail modal */}
      <DetailModal
        employee={selected}
        onClose={() => setSelected(null)}
        onUpdated={(emp) => {
          setSelected(emp);
          setRows((list) => list.map((r) => (r.id === emp.id ? { ...r, weeklyOffDay: emp.weeklyOffDay } : r)));
        }}
        onRefresh={async (id) => {
          // Reload the edited employee so the popup and the list show the saved values
          try {
            const res = await api.get(`/employees?id=${id}`);
            const fresh = (res?.data || [])[0];
            if (fresh) {
              setSelected(fresh);
              setRows((list) => list.map((r) => (r.id === fresh.id ? fresh : r)));
            }
          } catch {
            fetchList(page, activeTab, searchTerm, selectedCompany);
          }
        }}
      />

      {/* Inline keyframe for modal pop-in */}
      <style>{`@keyframes modalIn { from { opacity:0; transform:scale(.95) } to { opacity:1; transform:scale(1) } }`}</style>
    </div>
  );
};

export default Employee;
