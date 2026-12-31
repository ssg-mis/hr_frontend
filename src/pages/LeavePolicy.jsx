import React, { useState, useEffect } from 'react';
import { Search, Calendar, User, FileText, Info, Users, UserCheck, UserX, Clock, Plus, X, Pencil, Check, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import { api } from '../lib/api';
import { fmtDate } from '../lib/dateFormat';
import { leaveYearOf, leaveYearLabel } from '../lib/leaveYear';

// Local YYYY-MM-DD for <input type="date">
const toDateInput = (d) => {
    const dt = new Date(d);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

// One row per calendar date of each leave, oldest first
const toDayRows = (entries) => entries.flatMap((l) => {
    const rows = [];
    const d = new Date(`${toDateInput(l.startDate)}T00:00:00`);
    const end = new Date(`${toDateInput(l.endDate)}T00:00:00`);
    for (; d <= end; d.setDate(d.getDate() + 1)) {
        rows.push({
            key: `${l.id}-${toDateInput(d)}`,
            sort: toDateInput(d),
            code: l.leaveCode,
            date: fmtDate(toDateInput(d)),
            day: d.toLocaleDateString('en-US', { weekday: 'long' }),
            status: l.status,
            remark: l.remark,
        });
    }
    return rows;
}).sort((a, b) => a.sort.localeCompare(b.sort));

const LEAVE_STATUS_STYLES = {
    'Approved': 'bg-green-100 text-green-800',
    'Rejected': 'bg-red-100 text-red-800',
    'Pending HOD': 'bg-amber-100 text-amber-800',
    'Pending HR': 'bg-blue-100 text-blue-800',
};

const LeavePolicy = () => {
    const { user, isAdmin, isHR, isEmployeeOnly } = useAuthStore();
    const [activeTab, setActiveTab] = useState('leaves');
    const [searchTerm, setSearchTerm] = useState('');
    const [showHolidayModal, setShowHolidayModal] = useState(false);
    const [showOvertimeModal, setShowOvertimeModal] = useState(false);
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear()); // calendar year, attendance/OT
    const [leaveYear, setLeaveYear] = useState(leaveYearOf()); // financial year, leave
    
    const [holidays, setHolidays] = useState([]);
    const [leaveRecordSummary, setLeaveRecordSummary] = useState([]);
    const [leaveStats, setLeaveStats] = useState([]);
    const [employeeLeaves, setEmployeeLeaves] = useState([]);
    const [leavePolicies, setLeavePolicies] = useState([]);
    const [activeEmployees, setActiveEmployees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [normalOnly, setNormalOnly] = useState(false); // Normal Leave card clicked: list only employees who took it
    const [editingPolicyId, setEditingPolicyId] = useState(null);
    const [editingBalance, setEditingBalance] = useState('');

    const [holidayFormData, setHolidayFormData] = useState({ date: '', day: '', name: '' });
    const [overtimeFormData, setOvertimeFormData] = useState({ employeeCode: '', date: '', overtimeHours: '' });

    const [summaryPage, setSummaryPage] = useState(1);
    const [summaryLimit, setSummaryLimit] = useState(25);
    const [summaryPagination, setSummaryPagination] = useState({
        page: 1,
        limit: 25,
        total: 0,
        totalPages: 1
    });

    // Manage an employee's leave entries (edit / delete) — HR/Admin only
    const [managingEmp, setManagingEmp] = useState(null); // summary row
    const [empLeaveEntries, setEmpLeaveEntries] = useState([]);
    const [entriesLoading, setEntriesLoading] = useState(false);
    const [editingEntry, setEditingEntry] = useState(null); // original leave row
    const [entryForm, setEntryForm] = useState({ startDate: '', endDate: '', leaveCode: '', status: '', remark: '' });
    const [savingEntry, setSavingEntry] = useState(false);
    // Date-wise leave record of one employee (view only)
    const [detailEmp, setDetailEmp] = useState(null); // summary row
    // Add Leave (HR/Admin adds an approved leave for any employee)
    const [showAddLeave, setShowAddLeave] = useState(false);
    const [addLeaveForm, setAddLeaveForm] = useState({ employeeId: '', leaveCode: '', startDate: '', endDate: '', remark: '' });
    const [addingLeave, setAddingLeave] = useState(false);
    const [editingAllowed, setEditingAllowed] = useState(null); // leaveCode being edited
    const [allowedValue, setAllowedValue] = useState('');
    const [savingAllowed, setSavingAllowed] = useState(false);
    const [editingNl, setEditingNl] = useState(null); // 'opening' | 'consumed' | 'balance'
    const [nlValue, setNlValue] = useState('');
    const [savingNl, setSavingNl] = useState(false);

    const isFirstRunSearch = React.useRef(true);

    const fetchLeaveSummary = async (page = summaryPage, limit = summaryLimit, year = leaveYear, search = searchTerm, onlyCode = normalOnly ? 'NL' : '') => {
        try {
            const summaryData = await api.get(`/leaves/summary?year=${year}&page=${page}&limit=${limit}&search=${encodeURIComponent(search)}${onlyCode ? `&onlyCode=${onlyCode}` : ''}`);
            if (summaryData.success) {
                setLeaveRecordSummary(summaryData.data || []);
                setSummaryPagination(summaryData.pagination || {
                    page: 1,
                    limit: 25,
                    total: summaryData.data ? summaryData.data.length : 0,
                    totalPages: 1
                });
            }
        } catch (error) {
            console.error('Error fetching leave summary:', error);
        }
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            // 1. Fetch Leave Policies
            const policyData = await api.get('/leaves/policies');
            const realPolicies = policyData.success ? policyData.data : [];
            setLeavePolicies(realPolicies);

            // 2. Fetch Holidays
            const holidayData = await api.get('/calendar');
            const realHolidays = holidayData.success ? holidayData.data.filter(ev => ev.type === 'holiday') : [];
            setHolidays(realHolidays.map(h => ({
                date: fmtDate(h.date),
                day: new Date(h.date).toLocaleDateString('en-US', { weekday: 'long' }),
                name: h.title
            })));

            // 3. Fetch Monthly Attendance for Overtime
            const attendanceData = await api.get(`/attendance/monthly?month=${selectedMonth}&year=${selectedYear}`);
            const monthlyAttendance = attendanceData.success ? attendanceData.data : [];
            setEmployeeLeaves(monthlyAttendance.map(emp => ({
                id: emp.emp_code,
                name: emp.name,
                designation: emp.department,
                total: emp.leaveDays || 0,
                overtime: emp.otHrs || 0
            })));

            // 4. Fetch Leave Record Summary (yearly, server-side paginated)
            await fetchLeaveSummary(1, summaryLimit, leaveYear, searchTerm);
            setSummaryPage(1);

            // 5. Fetch Active Employees
            const activeData = await api.get('/employees/active');
            if (activeData.success) {
                setActiveEmployees(activeData.data);
            }

            // Update Stats based on real policies
            const stats = realPolicies.map((p, i) => {
                const colors = [
                    { bg: 'bg-red-100', text: 'text-red-600', icon: UserX },
                    { bg: 'bg-green-100', text: 'text-green-600', icon: UserCheck },
                    { bg: 'bg-amber-100', text: 'text-amber-600', icon: Clock },
                    { bg: 'bg-blue-100', text: 'text-blue-600', icon: Users }
                ];
                const color = colors[i % colors.length];
                return {
                    id: p.id,
                    type: p.leaveName,
                    code: p.leaveCode,
                    balance: p.balance,
                    total: `${p.balance} Days`,
                    ...color
                };
            });
            setLeaveStats(stats);
        } catch (error) {
            console.error('Error fetching leave policy data:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [selectedMonth, selectedYear, leaveYear]);

    useEffect(() => {
        if (isFirstRunSearch.current) {
            isFirstRunSearch.current = false;
            return;
        }
        const delayDebounceFn = setTimeout(() => {
            setSummaryPage(1);
            fetchLeaveSummary(1, summaryLimit, leaveYear, searchTerm);
        }, 500);

        return () => clearTimeout(delayDebounceFn);
    }, [searchTerm]);

    const handleSummaryPageChange = (newPage) => {
        if (newPage >= 1 && newPage <= summaryPagination.totalPages) {
            setSummaryPage(newPage);
            fetchLeaveSummary(newPage, summaryLimit, leaveYear, searchTerm);
        }
    };

    const filteredHolidays = holidays.filter(h =>
        h.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        h.date.includes(searchTerm)
    );

    const filteredEmployeesSummary = leaveRecordSummary;

    const filteredOvertime = employeeLeaves.filter(emp =>
        emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.designation.toLowerCase().includes(searchTerm.toLowerCase())
    );

    // Keep the open modal's balance cards in sync after an edit/delete refreshes the summary.
    useEffect(() => {
        if (!managingEmp) return;
        const fresh = leaveRecordSummary.find((r) => r.employeeId === managingEmp.employeeId);
        if (fresh && fresh !== managingEmp) setManagingEmp(fresh);
    }, [leaveRecordSummary]);

    const loadEmpLeaveEntries = async (emp) => {
        setEntriesLoading(true);
        try {
            const res = await api.get(`/leaves/employee/${emp.employeeId}`);
            const rows = (res.data || []).filter(l => leaveYearOf(l.startDate) === Number(leaveYear));
            rows.sort((a, b) => new Date(b.startDate) - new Date(a.startDate));
            setEmpLeaveEntries(rows);
        } catch (error) {
            toast.error(error.message || 'Failed to load leave entries');
            setEmpLeaveEntries([]);
        } finally {
            setEntriesLoading(false);
        }
    };

    const openLeaveDetails = (emp) => {
        setDetailEmp(emp);
        setEmpLeaveEntries([]);
        loadEmpLeaveEntries(emp);
    };

    const openManageLeaves = (emp) => {
        setManagingEmp(emp);
        setEditingEntry(null);
        setEmpLeaveEntries([]);
        loadEmpLeaveEntries(emp);
    };

    const closeManageLeaves = () => {
        setEditingAllowed(null);
        setEditingNl(null);
        setManagingEmp(null);
        setEditingEntry(null);
    };

    // Save this employee's allowed days for one leave type (null = reset to company default)
    const saveAllowed = async (leaveCode, value) => {
        if (value !== null) {
            const n = Number(value);
            if (value === '' || !Number.isInteger(n) || n < 0 || n > 365) {
                toast.error('Enter a whole number between 0 and 365');
                return;
            }
        }
        setSavingAllowed(true);
        try {
            await api.put(`/leaves/balance/${managingEmp.employeeId}`, {
                year: Number(leaveYear),
                leaveCode,
                allowed: value === null ? null : Number(value),
            });
            toast.success(value === null ? `${leaveCode} reset to default` : `${leaveCode} allowed updated`);
            setEditingAllowed(null);
            fetchLeaveSummary();
        } catch (error) {
            toast.error(error.message || 'Failed to update allowed days');
        } finally {
            setSavingAllowed(false);
        }
    };

    // Edit this employee's Normal Leave: Opening, Consumed or Balance (Balance = Opening - Consumed)
    const saveNl = async (field, value) => {
        const n = Number(value);
        if (value === '' || !Number.isInteger(n) || n < 0 || n > 365) {
            toast.error('Enter a whole number between 0 and 365');
            return;
        }
        setSavingNl(true);
        try {
            await api.put(`/leaves/balance/${managingEmp.employeeId}`, {
                year: Number(leaveYear),
                leaveCode: 'NL',
                [field]: n,
            });
            toast.success(`NL ${field} updated`);
            setEditingNl(null);
            fetchLeaveSummary();
        } catch (error) {
            toast.error(error.message || 'Failed to update Normal Leave');
        } finally {
            setSavingNl(false);
        }
    };

    const toggleNormalOnly = (on) => {
        setNormalOnly(on);
        setSummaryPage(1);
        fetchLeaveSummary(1, summaryLimit, leaveYear, searchTerm, on ? 'NL' : '');
    };

    const openAddLeave = (code) => {
        setAddLeaveForm({ employeeId: '', leaveCode: typeof code === 'string' ? code : (leavePolicies[0]?.leaveCode || ''), startDate: '', endDate: '', remark: '' });
        setShowAddLeave(true);
    };

    const handleAddLeave = async (e) => {
        e.preventDefault();
        const f = addLeaveForm;
        if (!f.employeeId || !f.leaveCode || !f.startDate || !f.endDate) {
            toast.error('Select employee, leave type and dates');
            return;
        }
        if (f.endDate < f.startDate) {
            toast.error('End date cannot be before start date');
            return;
        }
        const emp = activeEmployees.find((x) => String(x.employee_id) === String(f.employeeId));
        setAddingLeave(true);
        try {
            await api.post('/leaves', {
                employeeId: Number(f.employeeId),
                leaveCode: f.leaveCode,
                startDate: f.startDate,
                endDate: f.endDate,
                remark: f.remark || undefined,
                departmentId: emp?.department_id || undefined,
                directApprove: true,
            });
            toast.success('Leave added');
            setShowAddLeave(false);
            fetchLeaveSummary();
            if (managingEmp && String(managingEmp.employeeId) === String(f.employeeId)) loadEmpLeaveEntries(managingEmp);
        } catch (error) {
            toast.error(error.message || 'Failed to add leave');
        } finally {
            setAddingLeave(false);
        }
    };

    const startEditEntry = (entry) => {
        setEditingEntry(entry);
        setEntryForm({
            startDate: toDateInput(entry.startDate),
            endDate: toDateInput(entry.endDate),
            leaveCode: entry.leaveCode,
            status: entry.status,
            remark: entry.remark || '',
        });
    };

    const saveEntry = async () => {
        if (!entryForm.startDate || !entryForm.endDate) {
            toast.error('Start and end date are required');
            return;
        }
        if (entryForm.endDate < entryForm.startDate) {
            toast.error('End date cannot be before start date');
            return;
        }
        // Send only what changed, so untouched dates are not re-written.
        const payload = {};
        if (entryForm.startDate !== toDateInput(editingEntry.startDate)) payload.startDate = entryForm.startDate;
        if (entryForm.endDate !== toDateInput(editingEntry.endDate)) payload.endDate = entryForm.endDate;
        if (entryForm.leaveCode !== editingEntry.leaveCode) payload.leaveCode = entryForm.leaveCode;
        if (entryForm.status !== editingEntry.status) payload.status = entryForm.status;
        if (entryForm.remark !== (editingEntry.remark || '')) payload.remark = entryForm.remark;
        if (Object.keys(payload).length === 0) {
            setEditingEntry(null);
            return;
        }
        setSavingEntry(true);
        try {
            await api.put(`/leaves/${editingEntry.id}/record`, payload);
            toast.success('Leave entry updated');
            setEditingEntry(null);
            loadEmpLeaveEntries(managingEmp);
            fetchLeaveSummary();
        } catch (error) {
            toast.error(error.message || 'Failed to update leave entry');
        } finally {
            setSavingEntry(false);
        }
    };

    const deleteEntry = async (entry) => {
        const range = `${fmtDate(entry.startDate)} – ${fmtDate(entry.endDate)}`;
        if (!window.confirm(`Delete ${entry.leaveCode} leave (${range}) for ${managingEmp.name}? This cannot be undone.`)) return;
        try {
            await api.delete(`/leaves/${entry.id}`);
            toast.success('Leave entry deleted');
            if (editingEntry?.id === entry.id) setEditingEntry(null);
            loadEmpLeaveEntries(managingEmp);
            fetchLeaveSummary();
        } catch (error) {
            toast.error(error.message || 'Failed to delete leave entry');
        }
    };

    const handleEditPolicy = (policy) => {
        if (!isAdmin && !isHR) return;
        setEditingPolicyId(policy.id);
        setEditingBalance(String(policy.balance));
    };

    const handleCancelEdit = () => {
        setEditingPolicyId(null);
        setEditingBalance('');
    };

    const handleSavePolicy = async (policyId) => {
        if (!isAdmin && !isHR) return;
        try {
            const result = await api.patch(`/leaves/policies/${policyId}`, { balance: Number(editingBalance) });
            if (result.success) {
                toast.success('Leave balance updated!');
                setEditingPolicyId(null);
                setEditingBalance('');
                fetchData();
            } else {
                toast.error(result.message || 'Failed to update');
            }
        } catch (error) {
            console.error('Error updating policy:', error);
            toast.error('Failed to update leave balance');
        }
    };

    const handleHolidayInputChange = (e) => {
        const { name, value } = e.target;
        setHolidayFormData(prev => {
            const updated = { ...prev, [name]: value };
            if (name === 'date' && value) {
                const dateObj = new Date(value);
                updated.day = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
            }
            return updated;
        });
    };

    const handleAddHoliday = async (e) => {
        e.preventDefault();
        if (!isAdmin && !isHR) return;
        try {
            const result = await api.post('/calendar', {
                title: holidayFormData.name,
                date: holidayFormData.date,
                time: '',
                location: '',
                type: 'holiday',
                description: `Day: ${holidayFormData.day}`
            });
            if (result.success) {
                setShowHolidayModal(false);
                setHolidayFormData({ date: '', day: '', name: '' });
                fetchData();
                toast.success('Holiday added successfully!');
            } else {
                toast.error(result.message || 'Failed to add holiday');
            }
        } catch (error) {
            console.error('Error adding holiday:', error);
            toast.error('Failed to add holiday');
        }
    };

    const handleOvertimeInputChange = (e) => {
        const { name, value } = e.target;
        setOvertimeFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const handleAddOvertime = async (e) => {
        e.preventDefault();
        if (!isAdmin && !isHR) return;
        try {
            const result = await api.post('/attendance/overtime', {
                employeeCode: overtimeFormData.employeeCode,
                date: overtimeFormData.date,
                overtimeHours: parseFloat(overtimeFormData.overtimeHours)
            });
            if (result.success) {
                setShowOvertimeModal(false);
                setOvertimeFormData({ employeeCode: '', date: '', overtimeHours: '' });
                fetchData();
                toast.success('Overtime logged successfully!');
            } else {
                toast.error(result.message || 'Failed to log overtime');
            }
        } catch (error) {
            console.error('Error logging overtime:', error);
            toast.error('Failed to log overtime');
        }
    };

    const renderHolidayTable = () => (
        <table className="min-w-full divide-y divide-white">
            <thead className="bg-gray-100">
                <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Day</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Holiday Name</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-white">
                {filteredHolidays.length > 0 ? (
                    filteredHolidays.map((item, index) => (
                        <tr key={index} className="hover:bg-white text-sm text-gray-500">
                            <td className="px-6 py-4 whitespace-nowrap">{item.date}</td>
                            <td className="px-6 py-4 whitespace-nowrap">{item.day}</td>
                            <td className="px-6 py-4 whitespace-nowrap font-medium text-gray-900">{item.name}</td>
                        </tr>
                    ))
                ) : (
                    <tr>
                        <td colSpan="3" className="px-6 py-12 text-center text-gray-500">No holidays found.</td>
                    </tr>
                )}
            </tbody>
        </table>
    );

    const renderOvertimeTable = () => (
        <table className="min-w-full divide-y divide-white">
            <thead className="bg-gray-100">
                <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee Code</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Designation</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider text-center">Overtime (Hours)</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-white">
                {filteredOvertime.length > 0 ? (
                    filteredOvertime.map((emp, index) => (
                        <tr key={index} className="hover:bg-white text-sm text-gray-500">
                            <td className="px-6 py-4 whitespace-nowrap">{emp.id}</td>
                            <td className="px-6 py-4 whitespace-nowrap font-medium text-gray-900">{emp.name}</td>
                            <td className="px-6 py-4 whitespace-nowrap">{emp.designation}</td>
                            <td className="px-6 py-4 whitespace-nowrap text-center text-indigo-600 font-bold">
                                {parseFloat(emp.overtime || 0).toFixed(2)} hrs
                            </td>
                        </tr>
                    ))
                ) : (
                    <tr>
                        <td colSpan="4" className="px-6 py-12 text-center text-gray-500">No overtime data found.</td>
                    </tr>
                )}
            </tbody>
        </table>
    );

    const renderEmployeeLeaveDisplay = () => {
        if (isEmployeeOnly) {
            const emp = filteredEmployeesSummary[0];
            if (!emp) {
                return (
                    <div className="text-center py-12 text-gray-500 font-semibold bg-white rounded-xl border border-gray-100 shadow-sm">
                        No leave records found.
                    </div>
                );
            }
            return (
                <div className="space-y-4 bg-white rounded-xl border border-gray-100 p-6 shadow-sm">
                    <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-4">
                        <User size={20} className="text-indigo-600" />
                        My Personal Leave Record
                    </h3>
                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                        <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-gray-50">
                                <tr>
                                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Type of Leave</th>
                                    <th className="px-6 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Leaves</th>
                                    <th className="px-6 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider text-red-600 font-bold">Leaves Taken</th>
                                    <th className="px-6 py-3.5 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider text-green-600 font-bold">Leaves Pending</th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                                {leavePolicies.map((policy, idx) => {
                                    const balance = emp.leaves?.[policy.leaveCode] || { limit: policy.balance || 0, taken: 0 };
                                    const pending = Math.max(0, balance.limit - balance.taken);
                                    return (
                                        <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                                            <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">{policy.leaveName}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-center text-gray-700 font-medium">{balance.limit}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-center font-bold text-red-700">{balance.taken}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-center font-bold text-green-700">{pending}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            );
        }

        return (
            <div className="space-y-8">
                {(!isEmployeeOnly) && (
                    <div className="flex flex-wrap lg:flex-nowrap gap-4">
                        {leaveStats.map((stat, idx) => {
                            const Icon = stat.icon;
                            const isEditing = editingPolicyId === stat.id;
                            return (
                                <div key={idx} className="flex-1 min-w-[180px] bg-white rounded-xl shadow-md border border-gray-100 p-4 flex items-center transition-all hover:shadow-lg relative group">
                                    <div className={`p-3 rounded-xl ${stat.bg} mr-4 shrink-0`}>
                                        <Icon size={22} className={stat.text} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider truncate">{stat.type.split(' (')[0]}</p>
                                        {isEditing ? (
                                            <div className="flex items-center gap-1 mt-1">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={editingBalance}
                                                    onChange={(e) => setEditingBalance(e.target.value)}
                                                    className="w-16 text-lg font-bold text-gray-800 border border-indigo-300 rounded px-1 py-0.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                                    autoFocus
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') handleSavePolicy(stat.id);
                                                        if (e.key === 'Escape') handleCancelEdit();
                                                    }}
                                                />
                                                <button
                                                    onClick={() => handleSavePolicy(stat.id)}
                                                    className="p-1 text-green-600 hover:bg-green-50 rounded transition-colors"
                                                    title="Save"
                                                >
                                                    <Check size={16} />
                                                </button>
                                                <button
                                                    onClick={handleCancelEdit}
                                                    className="p-1 text-red-500 hover:bg-red-50 rounded transition-colors"
                                                    title="Cancel"
                                                >
                                                    <X size={16} />
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex items-baseline gap-1">
                                                <h3 className="text-xl font-bold text-gray-800">{stat.total.split(' ')[0]}</h3>
                                                <span className="text-[10px] text-gray-400 font-medium">Days</span>
                                            </div>
                                        )}
                                    </div>
                                    {!isEditing && (isAdmin || isHR) && (
                                        <button
                                            onClick={() => handleEditPolicy(stat)}
                                            className="absolute top-2 right-2 p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                                            title={`Edit ${stat.type} balance`}
                                        >
                                            <Pencil size={14} />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                        {/* Normal Leave: plain paid leave, no policy balance */}
                        <div
                            onClick={() => toggleNormalOnly(true)}
                            className={`flex-1 min-w-[180px] bg-white rounded-xl shadow-md border p-4 flex items-center transition-all hover:shadow-lg cursor-pointer ${normalOnly ? 'border-emerald-400 ring-2 ring-emerald-200' : 'border-gray-100'}`}
                            title="Click to see employees who took Normal Leave"
                        >
                            <div className="p-3 rounded-xl bg-emerald-100 mr-4 shrink-0">
                                <Calendar size={22} className="text-emerald-600" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider truncate">Normal Leave</p>
                                <div className="flex items-baseline gap-1">
                                    <h3 className="text-xl font-bold text-gray-800">No limit</h3>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {normalOnly && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                        <div className="text-sm text-emerald-800">
                            <b>Normal Leave</b> — showing only employees who took Normal Leave in {leaveYearLabel(leaveYear)}.
                        </div>
                        <div className="flex items-center gap-2">
                            {(isAdmin || isHR) && (
                                <button onClick={() => openAddLeave('NL')} className="inline-flex items-center px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700">
                                    <Plus size={14} className="mr-1" /> Add Normal Leave
                                </button>
                            )}
                            <button onClick={() => toggleNormalOnly(false)} className="px-3 py-1.5 rounded-md text-xs font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50">
                                Show all employees
                            </button>
                        </div>
                    </div>
                )}

                <div className="space-y-4">
                    <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                        <User size={20} className="text-indigo-600" />
                        Employee Leave Record Summary
                    </h3>
                    <div className="overflow-x-auto rounded-lg border border-gray-100 shadow-sm">
                        <table className="min-w-full divide-y divide-white">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee Code</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Designation</th>
                                    {leavePolicies.map((policy, idx) => (
                                        <th key={idx} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider text-center">
                                            {policy.leaveCode || policy.leaveName}
                                        </th>
                                    ))}
                                    <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center" title="Normal Leave: Opening | Consumed | Balance">NL (Open | Used | Bal)</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider text-center font-bold text-indigo-600">Total Taken</th>
                                    {(isAdmin || isHR) && (
                                        <th className="px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider text-center">Action</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white">
                                {filteredEmployeesSummary.length > 0 ? (
                                    filteredEmployeesSummary.map((emp, index) => (
                                        <tr key={index} className="hover:bg-white text-sm text-gray-500">
                                            <td className="px-6 py-4 whitespace-nowrap font-mono text-xs font-bold text-indigo-700">{emp.id}</td>
                                            <td className="px-6 py-4 whitespace-nowrap font-medium text-gray-900">{emp.name}</td>
                                            <td className="px-6 py-4 whitespace-nowrap">{emp.designation}</td>
                                            {leavePolicies.map((policy, idx) => {
                                                const balance = emp.leaves?.[policy.leaveCode] || { limit: policy.balance || 0, taken: 0 };
                                                return (
                                                    <td key={idx} className="px-6 py-4 whitespace-nowrap text-center text-indigo-600 font-medium">
                                                        {balance.limit}({balance.taken})
                                                    </td>
                                                );
                                            })}
                                            <td className="px-6 py-4 whitespace-nowrap text-center text-indigo-600 font-medium"><span title="Opening | Consumed | Balance">{emp.leaves?.NL?.limit || 0} | {emp.leaves?.NL?.taken || 0} | {(emp.leaves?.NL?.limit || 0) - (emp.leaves?.NL?.taken || 0)}</span></td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center font-bold text-indigo-700 bg-indigo-50/30">
                                                <div className="flex items-center justify-center gap-2">
                                                    <span>{emp.total}</span>
                                                    <button
                                                        onClick={() => openLeaveDetails(emp)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 font-bold rounded-lg text-xs transition-colors"
                                                    >
                                                        <FileText size={13} /> Details
                                                    </button>
                                                </div>
                                            </td>
                                            {(isAdmin || isHR) && (
                                                <td className="px-6 py-4 whitespace-nowrap text-center">
                                                    <button
                                                        onClick={() => openManageLeaves(emp)}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs transition-colors"
                                                    >
                                                        <Pencil size={13} /> Edit / Delete
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan={5 + leavePolicies.length + (isAdmin || isHR ? 1 : 0)} className="px-6 py-12 text-center text-gray-500">No employee leave record found.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    {summaryPagination && summaryPagination.totalPages > 1 && (
                        <div className="flex items-center justify-between mt-4 px-4 py-3 bg-white border border-gray-100 rounded-lg shadow-sm">
                            <div>
                                <p className="text-sm text-gray-700">
                                    Showing <span className="font-medium">{(summaryPagination.page - 1) * summaryPagination.limit + 1}</span> to <span className="font-medium">{Math.min(summaryPagination.page * summaryPagination.limit, summaryPagination.total)}</span> of{' '}
                                    <span className="font-medium">{summaryPagination.total}</span> entries
                                </p>
                            </div>
                            <div className="flex items-center space-x-2">
                                <button
                                    onClick={() => handleSummaryPageChange(summaryPagination.page - 1)}
                                    disabled={summaryPagination.page === 1}
                                    className="px-3 py-1.5 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Previous
                                </button>
                                <span className="text-sm text-gray-600 font-medium px-2">
                                    Page {summaryPagination.page} of {summaryPagination.totalPages}
                                </span>
                                <button
                                    onClick={() => handleSummaryPageChange(summaryPagination.page + 1)}
                                    disabled={summaryPagination.page === summaryPagination.totalPages}
                                    className="px-3 py-1.5 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="space-y-6">
            <div className="bg-white p-4 rounded-lg shadow flex flex-wrap items-center gap-4">
                <div className="flex-1 min-w-[300px]">
                    <div className="relative w-full">
                        <input
                            type="text"
                            placeholder="Search..."
                            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-500"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                        <Search size={20} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
                    </div>
                </div>

                {activeTab === 'leaves' && (
                    <select
                        className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-700"
                        value={leaveYear}
                        onChange={(e) => setLeaveYear(Number(e.target.value))}
                        title="Leave year: April to March"
                    >
                        {[leaveYearOf() - 1, leaveYearOf(), leaveYearOf() + 1].map(y => (
                            <option key={y} value={y}>{leaveYearLabel(y)}</option>
                        ))}
                    </select>
                )}

                {activeTab === 'overtime' && (
                    <div className="flex items-center gap-2">
                        <select
                            className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-700"
                            value={selectedMonth}
                            onChange={(e) => setSelectedMonth(Number(e.target.value))}
                        >
                            {[...Array(12)].map((_, i) => (
                                <option key={i + 1} value={i + 1}>
                                    {new Date(0, i).toLocaleString('en-US', { month: 'long' })}
                                </option>
                            ))}
                        </select>
                        <select
                            className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-700"
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(Number(e.target.value))}
                        >
                            {['2025', '2026', '2027'].map(y => (
                                <option key={y} value={Number(y)}>{y}</option>
                            ))}
                        </select>
                    </div>
                )}

                {activeTab === 'leaves' && (isAdmin || isHR) && (
                    <button
                        className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
                        onClick={openAddLeave}
                    >
                        <Plus size={16} className="mr-2" />
                        Add Leave
                    </button>
                )}

                {activeTab === 'holidays' && (isAdmin || isHR) && (
                    <button
                        className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
                        onClick={() => setShowHolidayModal(true)}
                    >
                        <Plus size={16} className="mr-2" />
                        Add Holiday
                    </button>
                )}

                {activeTab === 'overtime' && (isAdmin || isHR) && (
                    <button
                        className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
                        onClick={() => setShowOvertimeModal(true)}
                    >
                        <Plus size={16} className="mr-2" />
                        Add Overtime
                    </button>
                )}
            </div>

            <div className="bg-white rounded-lg shadow">
                <div className="border-b border-gray-200">
                    <nav className="flex -mb-px">
                        <button
                            onClick={() => { setActiveTab('leaves'); setSearchTerm(''); }}
                            className={`py-4 px-6 text-center border-b-2 font-medium text-sm transition-colors ${activeTab === 'leaves'
                                ? 'border-indigo-500 text-indigo-600'
                                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                        >
                            Employee Leave Record
                        </button>
                        <button
                            onClick={() => { setActiveTab('holidays'); setSearchTerm(''); }}
                            className={`py-4 px-6 text-center border-b-2 font-medium text-sm transition-colors ${activeTab === 'holidays'
                                ? 'border-indigo-500 text-indigo-600'
                                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                        >
                            Company Holiday List
                        </button>
                        {!isEmployeeOnly && (
                            <button
                                onClick={() => { setActiveTab('overtime'); setSearchTerm(''); }}
                                className={`py-4 px-6 text-center border-b-2 font-medium text-sm transition-colors ${activeTab === 'overtime'
                                    ? 'border-indigo-500 text-indigo-600'
                                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                    }`}
                            >
                                Overtime
                            </button>
                        )}
                    </nav>
                </div>

                <div className="p-6">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-20 space-y-4">
                            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
                            <p className="text-gray-500 font-medium animate-pulse">Fetching records...</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto scrollbar-hide">
                            {activeTab === 'holidays' ? renderHolidayTable() : activeTab === 'overtime' ? renderOvertimeTable() : renderEmployeeLeaveDisplay()}
                        </div>
                    )}
                </div>
            </div>

            {/* Date-wise Leave Details Modal */}
            {detailEmp && (() => {
                const rows = toDayRows(empLeaveEntries);
                // "Taken" also holds days used before the system (opening data), which have no dates
                const undated = Object.entries(detailEmp.leaves || {})
                    .map(([code, v]) => [code, v.taken - rows.filter((r) => r.code === code && r.status === 'Approved').length])
                    .filter(([, days]) => days > 0);
                return (
                    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-500/30">
                        <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[85vh]">
                            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                                <div>
                                    <h2 className="text-xl font-bold text-gray-800">Leave Details – {leaveYearLabel(leaveYear)}</h2>
                                    <p className="text-sm text-gray-500 mt-0.5">{detailEmp.name} · {detailEmp.id} · Total taken: {detailEmp.total}</p>
                                </div>
                                <button onClick={() => setDetailEmp(null)} className="text-gray-400 hover:text-gray-600">
                                    <X size={24} />
                                </button>
                            </div>
                            <div className="p-6 overflow-auto flex-1">
                                {entriesLoading ? (
                                    <p className="text-center text-gray-500 py-8">Loading...</p>
                                ) : rows.length === 0 && undated.length === 0 ? (
                                    <p className="text-center text-gray-500 py-8">No leave record in this year.</p>
                                ) : (
                                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                                        <thead className="bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
                                            <tr>
                                                {['#', 'Leave', 'Date', 'Day', 'Status', 'Reason'].map((h) => (
                                                    <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-gray-700">
                                            {undated.map(([code, days]) => (
                                                <tr key={code} className="bg-amber-50/50">
                                                    <td className="px-4 py-3">–</td>
                                                    <td className="px-4 py-3 font-bold">{code}</td>
                                                    <td className="px-4 py-3" colSpan={4}>{days} day(s) used before the system (opening data, dates not available)</td>
                                                </tr>
                                            ))}
                                            {rows.map((r, i) => (
                                                <tr key={r.key}>
                                                    <td className="px-4 py-3">{i + 1}</td>
                                                    <td className="px-4 py-3 font-bold">{r.code}</td>
                                                    <td className="px-4 py-3 whitespace-nowrap">{r.date}</td>
                                                    <td className="px-4 py-3">{r.day}</td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${LEAVE_STATUS_STYLES[r.status] || ''}`}>{r.status}</span>
                                                    </td>
                                                    <td className="px-4 py-3">{r.remark || '–'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* Manage Employee Leave Entries Modal */}
            {managingEmp && (
                <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-500/30">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[85vh]">
                        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                            <div>
                                <h2 className="text-xl font-bold text-gray-800">Leave Record – {leaveYearLabel(leaveYear)}</h2>
                                <p className="text-sm text-gray-500 mt-0.5">{managingEmp.name} · {managingEmp.id}</p>
                            </div>
                            <button onClick={closeManageLeaves} className="text-gray-400 hover:text-gray-600">
                                <X size={24} />
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto flex-1">
                            {/* Balance summary: Allowed / Taken / Remaining per leave type */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
                                {leavePolicies.map((policy) => {
                                    const b = managingEmp.leaves?.[policy.leaveCode] || { limit: policy.balance || 0, taken: 0 };
                                    const remaining = Number(b.limit) - Number(b.taken);
                                    return (
                                        <div key={policy.leaveCode} className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3">
                                            <p className="text-xs font-bold text-indigo-700 uppercase" title={policy.leaveName}>{policy.leaveCode}</p>
                                            <div className="mt-2 space-y-0.5 text-xs text-gray-600">
                                                <div className="flex justify-between items-center">
                                                    <span>Allowed{b.custom && <span title="Custom for this employee" className="ml-1 text-indigo-500">*</span>}</span>
                                                    {editingAllowed === policy.leaveCode ? (
                                                        <span className="flex items-center gap-1">
                                                            <input
                                                                type="number" min="0" max="365" autoFocus
                                                                value={allowedValue}
                                                                onChange={(e) => setAllowedValue(e.target.value)}
                                                                onKeyDown={(e) => { if (e.key === 'Enter') saveAllowed(policy.leaveCode, allowedValue); if (e.key === 'Escape') setEditingAllowed(null); }}
                                                                className="w-14 border border-gray-300 rounded px-1 py-0.5 text-right bg-white text-gray-800"
                                                            />
                                                            <button onClick={() => saveAllowed(policy.leaveCode, allowedValue)} disabled={savingAllowed} title="Save" className="text-green-600 hover:bg-green-50 rounded p-0.5 disabled:opacity-50"><Check size={14} /></button>
                                                            <button onClick={() => setEditingAllowed(null)} disabled={savingAllowed} title="Cancel" className="text-gray-500 hover:bg-gray-100 rounded p-0.5"><X size={14} /></button>
                                                        </span>
                                                    ) : (
                                                        <span className="flex items-center gap-1">
                                                            <span className="font-semibold text-gray-800">{b.limit}</span>
                                                            <button onClick={() => { setEditingAllowed(policy.leaveCode); setAllowedValue(String(b.limit)); }} title={`Edit ${policy.leaveCode} allowed`} className="text-indigo-600 hover:bg-indigo-100 rounded p-0.5"><Pencil size={12} /></button>
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex justify-between"><span>Taken</span><span className="font-semibold text-gray-800">{b.taken}</span></div>
                                                <div className="flex justify-between border-t border-indigo-100 pt-0.5">
                                                    <span>Remaining</span>
                                                    <span className={`font-bold ${remaining < 0 ? 'text-red-600' : 'text-green-600'}`}>{remaining}</span>
                                                </div>
                                                {b.custom && editingAllowed !== policy.leaveCode && (
                                                    <button onClick={() => saveAllowed(policy.leaveCode, null)} disabled={savingAllowed} className="text-[11px] text-indigo-600 hover:underline pt-0.5">Reset to default ({policy.balance})</button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                                {(() => {
                                    const nl = managingEmp.leaves?.NL || { limit: 0, taken: 0 };
                                    const bal = Number(nl.limit) - Number(nl.taken);
                                    return (
                                        <div className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3">
                                            <p className="text-xs font-bold text-emerald-700 uppercase" title="Normal Leave">NL</p>
                                            <div className="mt-2 space-y-0.5 text-xs text-gray-600">
                                                {[
                                                    { key: 'opening', label: 'Opening', value: Number(nl.limit), cls: 'font-semibold text-gray-800' },
                                                    { key: 'consumed', label: 'Consumed', value: Number(nl.taken), cls: 'font-semibold text-gray-800' },
                                                    { key: 'balance', label: 'Balance', value: bal, cls: `font-bold ${bal < 0 ? 'text-red-600' : 'text-green-600'}`, rowCls: 'border-t border-emerald-100 pt-0.5' },
                                                ].map((f) => (
                                                    <div key={f.key} className={`flex justify-between items-center ${f.rowCls || ''}`}>
                                                        <span>{f.label}</span>
                                                        {editingNl === f.key ? (
                                                            <span className="flex items-center gap-1">
                                                                <input
                                                                    type="number" min="0" max="365" autoFocus
                                                                    value={nlValue}
                                                                    onChange={(e) => setNlValue(e.target.value)}
                                                                    onKeyDown={(e) => { if (e.key === 'Enter') saveNl(f.key, nlValue); if (e.key === 'Escape') setEditingNl(null); }}
                                                                    className="w-14 border border-gray-300 rounded px-1 py-0.5 text-right bg-white text-gray-800"
                                                                />
                                                                <button onClick={() => saveNl(f.key, nlValue)} disabled={savingNl} title="Save" className="text-green-600 hover:bg-green-50 rounded p-0.5 disabled:opacity-50"><Check size={14} /></button>
                                                                <button onClick={() => setEditingNl(null)} disabled={savingNl} title="Cancel" className="text-gray-500 hover:bg-gray-100 rounded p-0.5"><X size={14} /></button>
                                                            </span>
                                                        ) : (
                                                            <span className="flex items-center gap-1">
                                                                <span className={f.cls}>{f.value}</span>
                                                                <button onClick={() => { setEditingNl(f.key); setNlValue(String(Math.max(0, f.value))); }} title={`Edit NL ${f.label.toLowerCase()}`} className="text-emerald-600 hover:bg-emerald-100 rounded p-0.5"><Pencil size={12} /></button>
                                                            </span>
                                                        )}
                                                    </div>
                                                ))}
                                                {editingNl && <p className="text-[10px] text-gray-500 pt-0.5">Balance = Opening − Consumed</p>}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>

                            <h3 className="text-sm font-bold text-gray-700 mb-2">Leave Entries – edit or delete</h3>
                            {entriesLoading ? (
                                <p className="text-center text-gray-500 py-10">Loading...</p>
                            ) : empLeaveEntries.length === 0 ? (
                                <p className="text-center text-gray-500 py-8 rounded-lg border border-dashed border-gray-200">No leave taken in {leaveYearLabel(leaveYear)} yet, so there is nothing to edit or delete.</p>
                            ) : (
                                <div className="overflow-x-auto rounded-lg border border-gray-100">
                                    <table className="min-w-full divide-y divide-gray-100 text-sm">
                                        <thead className="bg-gray-50">
                                            <tr>
                                                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">From</th>
                                                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">To</th>
                                                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                                                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                                                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Remark</th>
                                                <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {empLeaveEntries.map((entry) => editingEntry?.id === entry.id ? (
                                                <tr key={entry.id} className="bg-indigo-50/40">
                                                    <td className="px-4 py-2">
                                                        <input type="date" value={entryForm.startDate} onChange={(e) => setEntryForm({ ...entryForm, startDate: e.target.value })} className="border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-700" />
                                                    </td>
                                                    <td className="px-4 py-2">
                                                        <input type="date" value={entryForm.endDate} min={entryForm.startDate} onChange={(e) => setEntryForm({ ...entryForm, endDate: e.target.value })} className="border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-700" />
                                                    </td>
                                                    <td className="px-4 py-2">
                                                        <select value={entryForm.leaveCode} onChange={(e) => setEntryForm({ ...entryForm, leaveCode: e.target.value })} className="border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-700">
                                                            {leavePolicies.map((p) => (
                                                                <option key={p.leaveCode} value={p.leaveCode}>{p.leaveCode}</option>
                                                            ))}
                                                            <option value="NL">NL</option>
                                                        </select>
                                                    </td>
                                                    <td className="px-4 py-2">
                                                        <select value={entryForm.status} onChange={(e) => setEntryForm({ ...entryForm, status: e.target.value })} className="border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-700">
                                                            {Object.keys(LEAVE_STATUS_STYLES).map((st) => (
                                                                <option key={st} value={st}>{st}</option>
                                                            ))}
                                                        </select>
                                                    </td>
                                                    <td className="px-4 py-2">
                                                        <input type="text" value={entryForm.remark} onChange={(e) => setEntryForm({ ...entryForm, remark: e.target.value })} className="w-full border border-gray-300 rounded-md px-2 py-1 bg-white text-gray-700" />
                                                    </td>
                                                    <td className="px-4 py-2 whitespace-nowrap text-center">
                                                        <button onClick={saveEntry} disabled={savingEntry} title="Save" className="p-1.5 text-green-600 hover:bg-green-50 rounded-md disabled:opacity-50">
                                                            <Check size={16} />
                                                        </button>
                                                        <button onClick={() => setEditingEntry(null)} disabled={savingEntry} title="Cancel" className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-md">
                                                            <X size={16} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ) : (
                                                <tr key={entry.id} className="text-gray-700">
                                                    <td className="px-4 py-2 whitespace-nowrap">{fmtDate(entry.startDate)}</td>
                                                    <td className="px-4 py-2 whitespace-nowrap">{fmtDate(entry.endDate)}</td>
                                                    <td className="px-4 py-2 whitespace-nowrap font-medium">{entry.leaveCode}</td>
                                                    <td className="px-4 py-2 whitespace-nowrap">
                                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${LEAVE_STATUS_STYLES[entry.status] || 'bg-gray-100 text-gray-700'}`}>{entry.status}</span>
                                                    </td>
                                                    <td className="px-4 py-2 max-w-[200px] truncate" title={entry.remark || ''}>{entry.remark || '—'}</td>
                                                    <td className="px-4 py-2 whitespace-nowrap text-center">
                                                        <button onClick={() => startEditEntry(entry)} title="Edit" className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-md">
                                                            <Pencil size={16} />
                                                        </button>
                                                        <button onClick={() => deleteEntry(entry)} title="Delete" className="p-1.5 text-red-600 hover:bg-red-50 rounded-md">
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Add Holiday Modal */}
            {showHolidayModal && (
                <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md flex flex-col max-h-[85vh]">
                        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                            <h2 className="text-xl font-bold text-gray-800">Add New Holiday</h2>
                            <button onClick={() => setShowHolidayModal(false)} className="text-gray-400 hover:text-gray-600">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleAddHoliday} className="p-6 space-y-4 overflow-y-auto pr-1 flex-1">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
                                <input
                                    type="date"
                                    name="date"
                                    value={holidayFormData.date}
                                    onChange={handleHolidayInputChange}
                                    className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Day</label>
                                <input
                                    type="text"
                                    name="day"
                                    value={holidayFormData.day}
                                    className="w-full border border-gray-300 rounded-md px-4 py-3 bg-gray-100 text-gray-700 focus:outline-none"
                                    readOnly
                                    placeholder="Calculated automatically from date"
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Holiday Name *</label>
                                <input
                                    type="text"
                                    name="name"
                                    placeholder="Enter holiday name"
                                    value={holidayFormData.name}
                                    onChange={handleHolidayInputChange}
                                    className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
                                    required
                                />
                            </div>

                            <div className="pt-4 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowHolidayModal(false)}
                                    className="flex-1 px-4 py-3 border border-gray-300 rounded-md text-gray-700 font-medium hover:bg-gray-50 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-1 px-4 py-3 bg-indigo-600 text-white rounded-md font-medium hover:bg-indigo-700 transition-colors shadow-lg"
                                >
                                    Save Holiday
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Add Leave Modal */}
            {showAddLeave && (
                <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md flex flex-col max-h-[85vh]">
                        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                            <h2 className="text-xl font-bold text-gray-800">Add Leave</h2>
                            <button onClick={() => setShowAddLeave(false)} className="text-gray-400 hover:text-gray-600">
                                <X size={24} />
                            </button>
                        </div>
                        <form onSubmit={handleAddLeave} className="p-6 space-y-4 overflow-y-auto flex-1">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Employee *</label>
                                <select value={addLeaveForm.employeeId} onChange={(e) => setAddLeaveForm({ ...addLeaveForm, employeeId: e.target.value })} className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700" required>
                                    <option value="">Select Employee</option>
                                    {activeEmployees.map((emp) => (
                                        <option key={emp.employee_id} value={emp.employee_id}>
                                            {emp.employee_code} - {emp.name_as_per_aadhar}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Leave Type *</label>
                                <select value={addLeaveForm.leaveCode} onChange={(e) => setAddLeaveForm({ ...addLeaveForm, leaveCode: e.target.value })} className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700" required>
                                    {leavePolicies.map((p) => (
                                        <option key={p.leaveCode} value={p.leaveCode}>{p.leaveName} ({p.leaveCode})</option>
                                    ))}
                                    <option value="NL">Normal Leave (no type)</option>
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">From *</label>
                                    <input type="date" value={addLeaveForm.startDate} onChange={(e) => setAddLeaveForm({ ...addLeaveForm, startDate: e.target.value, endDate: addLeaveForm.endDate && addLeaveForm.endDate < e.target.value ? e.target.value : addLeaveForm.endDate })} className="w-full border border-gray-300 rounded-md px-3 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700" required />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">To *</label>
                                    <input type="date" value={addLeaveForm.endDate} min={addLeaveForm.startDate} onChange={(e) => setAddLeaveForm({ ...addLeaveForm, endDate: e.target.value })} className="w-full border border-gray-300 rounded-md px-3 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700" required />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Remark</label>
                                <input type="text" value={addLeaveForm.remark} onChange={(e) => setAddLeaveForm({ ...addLeaveForm, remark: e.target.value })} className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700" />
                            </div>
                            <p className="text-xs text-gray-500">Leave is saved as Approved. Normal Leave does not count against any leave type balance.</p>
                            <div className="pt-2 flex gap-3">
                                <button type="button" onClick={() => setShowAddLeave(false)} className="flex-1 px-4 py-3 border border-gray-300 rounded-md text-gray-700 font-medium hover:bg-gray-50 transition-colors">Cancel</button>
                                <button type="submit" disabled={addingLeave} className="flex-1 px-4 py-3 bg-indigo-600 text-white rounded-md font-medium hover:bg-indigo-700 transition-colors shadow-lg disabled:opacity-50">{addingLeave ? 'Saving...' : 'Add Leave'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Add Overtime Modal */}
            {showOvertimeModal && (
                <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md flex flex-col max-h-[85vh]">
                        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                            <h2 className="text-xl font-bold text-gray-800">Add Overtime Hours</h2>
                            <button onClick={() => setShowOvertimeModal(false)} className="text-gray-400 hover:text-gray-600">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleAddOvertime} className="p-6 space-y-4 overflow-y-auto pr-1 flex-1">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Employee *</label>
                                <select
                                    name="employeeCode"
                                    value={overtimeFormData.employeeCode}
                                    onChange={handleOvertimeInputChange}
                                    className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
                                    required
                                >
                                    <option value="">Select Employee</option>
                                    {activeEmployees.map(emp => (
                                        <option key={emp.employee_id} value={emp.employee_code}>
                                            {emp.employee_code} - {emp.name_as_per_aadhar}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Date *</label>
                                <input
                                    type="date"
                                    name="date"
                                    value={overtimeFormData.date}
                                    onChange={handleOvertimeInputChange}
                                    className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">Overtime Hours *</label>
                                <input
                                    type="number"
                                    name="overtimeHours"
                                    step="0.1"
                                    placeholder="Enter hours (e.g. 2.5)"
                                    value={overtimeFormData.overtimeHours}
                                    onChange={handleOvertimeInputChange}
                                    className="w-full border border-gray-300 rounded-md px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white text-gray-700"
                                    required
                                />
                            </div>

                            <div className="pt-4 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowOvertimeModal(false)}
                                    className="flex-1 px-4 py-3 border border-gray-300 rounded-md text-gray-700 font-medium hover:bg-gray-50 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-1 px-4 py-3 bg-indigo-600 text-white rounded-md font-medium hover:bg-indigo-700 transition-colors shadow-lg"
                                >
                                    Save Overtime
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default LeavePolicy;
