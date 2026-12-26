import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Check, Clock, Calendar, Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import { HodLabel, ApprovalChainInfo } from '../components/HodInfo';
import { api } from '../lib/api';
import SearchableEmployeeSelect from '../components/SearchableEmployeeSelect';
import NormalLeaveBalance from '../components/NormalLeaveBalance';
import { fmtDate } from '../lib/dateFormat';
import { leaveYearOf } from '../lib/leaveYear';

const LeaveManagement = () => {
  const { user, isAdmin, isHR, isHOD } = useAuthStore();
  const userRoles = user?.roles ?? (user?.role ? [user.role] : []);
  const userIsHOD = isHOD || userRoles.some(r => r.toLowerCase() === 'hod');
  const [searchTerm, setSearchTerm] = useState('');
  const [pendingLeaves, setPendingLeaves] = useState([]);
  const [approvedLeaves, setApprovedLeaves] = useState([]);
  const [rejectedLeaves, setRejectedLeaves] = useState([]);
  const [loading, setLoading] = useState(false);
  const [tableLoading, setTableLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedRow, setSelectedRow] = useState(null);
  const [activeTab, setActiveTab] = useState('pending');
  const [actionInProgress, setActionInProgress] = useState(null);
  const [editableDates, setEditableDates] = useState({ from: '', to: '' });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0
  });

  // New state for leave request modal
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // False when the logged-in user is not allowed to raise for the selected employee (see ApprovalChainInfo)
  const [canRaise, setCanRaise] = useState(true);
  const [employees, setEmployees] = useState([]);
  const [hods, setHods] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [formData, setFormData] = useState({
    employeeId: '',
    employeeCode: '',
    employeeName: '',
    department: '',
    departmentId: '',
    hodName: '',
    leaveType: '',
    leaveCode: '',
    fromDate: '',
    toDate: '',
    reason: ''
  });

  useEffect(() => {
    if (employees.length > 0 && user && !isAdmin) {
      const selfEmp = employees.find(emp => emp.id === user.employeeId);
      if (selfEmp) {
        setFormData(prev => ({
          ...prev,
          employeeName: selfEmp.name,
          employeeId: selfEmp.id,
          employeeCode: selfEmp.employeeCode,
          department: selfEmp.department,
          departmentId: selfEmp.departmentId,
          hodName: selfEmp.hodName,
          hodCode: selfEmp.hodCode
        }));
      }
    }
  }, [employees, user, isAdmin, isHR, showModal]);

  const isFirstRun = useRef(true);

  const handleCheckboxChange = (leaveId, rowData) => {
    if (selectedRow?.id === leaveId) {
      setSelectedRow(null);
      setEditableDates({ from: '', to: '' });
    } else {
      // Helper to ensure date is in YYYY-MM-DD format for input
      const formatForInput = (dateStr) => {
        if (!dateStr) return '';
        // If it's already ISO (has T or is YYYY-MM-DD), just split and take date part
        if (dateStr.includes('T')) return dateStr.split('T')[0];
        if (dateStr.includes('-')) return dateStr;
        // Fallback for old DD/MM/YYYY if any exists
        const parts = dateStr.split('/');
        if (parts.length === 3) {
          const [day, month, year] = parts;
          return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        }
        return dateStr;
      };

      setSelectedRow(rowData);
      setEditableDates({
        from: formatForInput(rowData.startDate),
        to: formatForInput(rowData.endDate)
      });
    }
  };

  const handleDateChange = (field, value) => {
    setEditableDates(prev => ({
      ...prev,
      [field]: value
    }));
  };

  // Employees this user is the assigned admin of (admin & HOD sheet); the server sends their
  // basic details and assigned HOD (an Employee login cannot list other employees otherwise)
  const [approvalScope, setApprovalScope] = useState({ adminOf: [], hodOf: [], employees: [] });
  useEffect(() => {
    api.get('/leaves/approval-scope')
      .then((r) => { if (r.success && r.data) setApprovalScope({ adminOf: [], hodOf: [], employees: [], ...r.data }); })
      .catch(() => {});
  }, []);
  const isAssignedAdmin = approvalScope.adminOf.length > 0;
  // Who can be picked in "New Leave Request": yourself, employees you are the assigned admin of,
  // and (Admin login) employees of the departments you head
  const canPickEmployee = isAdmin || isAssignedAdmin;
  const headedDepts = user?.headedDepartments || [];
  const requestableEmployees = (() => {
    if (!canPickEmployee) return employees;
    const mapped = approvalScope.employees || [];
    const mappedIds = new Set(mapped.map(e => Number(e.id)));
    const others = employees.filter(e =>
      !mappedIds.has(Number(e.id)) && (
        Number(e.id) === Number(user?.employeeId) ||
        (isAdmin && headedDepts.some(h => String(h.id) === String(e.departmentId) || h.name === e.department))));
    return [...others, ...mapped];
  })();

  // Fetch employees from backend
  const fetchEmployees = async () => {
    try {
      const result = await api.get('/employees/active?all=true');

      if (result.success) {
        setEmployees(result.data.map(emp => ({
          id: emp.employee_id,
          employeeCode: emp.employee_code,
          name: emp.name_as_per_aadhar,
          department: emp.department?.department_name || '',
          departmentId: emp.department_id || '',
          hodName: emp.department?.hod_name || '',
          hodCode: emp.department?.hod_code || ''
        })));
      }
    } catch (error) {
      console.error('Error fetching employee data:', error);
    }
  };

  // Fetch HODs from backend
  const fetchHods = async () => {
    try {
      const result = await api.get('/leaves/hods');
      if (result.success) {
        setHods(result.data);
      }
    } catch (error) {
      console.error('Error fetching HOD data:', error);
    }
  };

  // Fetch leave types from backend
  const fetchLeaveTypes = async () => {
    try {
      const result = await api.get('/leaves/policies');
      if (result.success) {
        setLeaveTypes(result.data);
      }
    } catch (error) {
      console.error('Error fetching leave types:', error);
    }
  };


  // Handle employee selection
  // Pick by id when given (names are not unique), else by name
  const handleEmployeeChange = (selectedName, selectedId) => {
    const selectedEmployee = selectedId != null
      ? requestableEmployees.find(emp => Number(emp.id) === Number(selectedId))
      : employees.find(emp => emp.name === selectedName);
    setFormData(prev => ({
      ...prev,
      employeeName: selectedName,
      employeeId: selectedEmployee ? selectedEmployee.id : '',
      employeeCode: selectedEmployee ? selectedEmployee.employeeCode : '',
      department: selectedEmployee ? selectedEmployee.department : '',
      departmentId: selectedEmployee ? selectedEmployee.departmentId : '',
      hodName: selectedEmployee ? selectedEmployee.hodName : '',
      hodCode: selectedEmployee ? selectedEmployee.hodCode : ''
    }));
  };

  // Handle form input changes
  const handleInputChange = (e) => {
    const { name, value } = e.target;

    if (name === 'employeeName') {
      handleEmployeeChange(value);
    } else if (name === 'leaveType') {
      const selectedPolicy = leaveTypes.find(type => type.leaveName === value);
      setFormData(prev => ({
        ...prev,
        leaveType: value,
        // Normal Leave has no policy row; it is deducted from the employee's Normal Leave balance
        leaveCode: selectedPolicy ? selectedPolicy.leaveCode : (value === 'Normal Leave' ? 'NL' : '')
      }));
    } else if (name === 'fromDate') {
      setFormData(prev => {
        const nextToDate = prev.toDate && prev.toDate < value ? '' : prev.toDate;
        return {
          ...prev,
          fromDate: value,
          toDate: nextToDate
        };
      });
    } else if (name === 'toDate') {
      setFormData(prev => {
        if (prev.fromDate && value < prev.fromDate) {
          toast.error("To Date cannot be before From Date");
          return prev;
        }
        return {
          ...prev,
          toDate: value
        };
      });
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
  };

  // Calculate days between dates
  const calculateDays = (startDateStr, endDateStr) => {
    if (!startDateStr || !endDateStr) return 0;

    let startDate, endDate;

    // Handle different date formats
    if (startDateStr.includes('/')) {
      const [startDay, startMonth, startYear] = startDateStr.split('/').map(Number);
      startDate = new Date(startYear, startMonth - 1, startDay);
    } else {
      startDate = new Date(startDateStr);
    }

    if (endDateStr.includes('/')) {
      const [endDay, endMonth, endYear] = endDateStr.split('/').map(Number);
      endDate = new Date(endYear, endMonth - 1, endDay);
    } else {
      endDate = new Date(endDateStr);
    }

    const diffTime = endDate - startDate;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays;
  };

  // Format date to DD/MM/YYYY
  const formatDOB = (dateString) => {
    if (!dateString) return '';

    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
      return dateString; // Return as-is if not a valid date
    }

    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();

    return `${day}/${month}/${year}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.employeeName || !formData.leaveType || !formData.fromDate || !formData.toDate || !formData.reason) {
      toast.error('Please fill all required fields');
      return;
    }

    try {
      setSubmitting(true);
      const result = await api.post('/leaves', {
        employeeId: formData.employeeId,
        employeeName: formData.employeeName,
        startDate: formData.fromDate,
        endDate: formData.toDate,
        remark: formData.reason,
        leaveCode: formData.leaveCode,
        hodName: userIsHOD ? 'N/A' : (formData.hodName || 'N/A'),
        departmentId: formData.departmentId
      });

      if (result.success) {
        toast.success('Leave Request submitted successfully!');
        setFormData({
          employeeId: '',
          employeeCode: '',
          employeeName: '',
          department: '',
          departmentId: '',
          hodName: '',
          leaveType: '',
          leaveCode: '',
          fromDate: '',
          toDate: '',
          reason: ''
        });
        setShowModal(false);
        fetchLeaveData(1);
      } else {
        toast.error('Failed to submit: ' + (result.message || 'Unknown error'));
      }
    } catch (error) {
      console.error('Insert error:', error);
      toast.error(error.message || 'Something went wrong!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveAction = async (item, action) => {
    setActionInProgress({ id: item.id, action });
    setLoading(true);

    try {
      let status;
      if (action === 'approve_hod') status = 'Pending HR';
      else if (action === 'approve_hr') status = 'Approved';
      else if (action === 'reject') status = 'Rejected';

      const result = await api.patch(`/leaves/${item.id}`, {
        status
      });

      if (result.success) {
        toast.success(`Leave ${status} for ${item.employeeName}`);
        fetchLeaveData(pagination.page);
      } else {
        throw new Error(result.message || "Update failed");
      }

    } catch (error) {
      console.error('Update error:', error);
      toast.error(`Failed to perform action: ${error.message}`);
    } finally {
      setLoading(false);
      setActionInProgress(null);
    }
  };

  const fetchLeaveData = async (page = 1) => {
    setLoading(true);
    setTableLoading(true);
    setError(null);

    try {
      const statusParam = activeTab === 'pending' ? 'Pending' : activeTab === 'approved' ? 'Approved' : 'Rejected';
      const result = await api.get(`/leaves?status=${statusParam}&page=${page}&limit=${pagination.limit}&search=${encodeURIComponent(searchTerm)}`);

      if (!result.success) {
        throw new Error(result.message || 'Failed to fetch leave data');
      }

      const processedData = result.data.map(leave => ({
        id: leave.id,
        timestamp: leave.createdAt,
        employeeId: leave.employeeId,
        employeeCode: leave.employeeCode,
        employeeName: leave.employeeName,
        startDate: leave.startDate.split('T')[0],
        endDate: leave.endDate.split('T')[0],
        remark: leave.remark,
        days: calculateDays(leave.startDate, leave.endDate),
        status: leave.status,
        leaveType: leave.leaveType,
        hodName: leave.hodName,
        hodCode: leave.hodCode,
        department: leave.department
      }));

      if (activeTab === 'pending') setPendingLeaves(processedData);
      else if (activeTab === 'approved') setApprovedLeaves(processedData);
      else setRejectedLeaves(processedData);

      setPagination(result.pagination || {
        page: 1,
        limit: 10,
        total: result.data.length,
        totalPages: 1
      });
    } catch (error) {
      console.error('Error fetching leave data:', error);
      setError(error.message);
      toast.error(`Failed to load leave data: ${error.message}`);
    } finally {
      setLoading(false);
      setTableLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= pagination.totalPages) {
      fetchLeaveData(newPage);
    }
  };

  useEffect(() => {
    fetchLeaveData(1);
  }, [activeTab]);

  useEffect(() => {
    if (showModal) {
      if (employees.length === 0) fetchEmployees();
      if (hods.length === 0) fetchHods();
      if (leaveTypes.length === 0) fetchLeaveTypes();
    }
  }, [showModal]);

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return isNaN(date.getTime()) ? dateString : fmtDate(date);
  };

  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }
    const delayDebounceFn = setTimeout(() => {
      fetchLeaveData(1);
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm]);

  const filteredPendingLeaves = pendingLeaves;

  const filteredApprovedLeaves = approvedLeaves;

  const filteredRejectedLeaves = rejectedLeaves;

  const renderPendingLeavesTable = () => (
    <table className="min-w-full divide-y divide-white">
      <thead className="bg-gray-100 sticky top-0 z-20">
        <tr>
          <th className="sticky left-0 z-20 bg-gray-100 px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider shadow-[1px_0_0_#e5e7eb]">Actions</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee Code</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">From</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">To</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Days</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Reason</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Leave Type</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-white">
        {tableLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} className="animate-pulse">
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-48"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-10"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-36"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-20"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-20"></div></td>
            </tr>
          ))
        ) : filteredPendingLeaves.length > 0 ? (
          filteredPendingLeaves.map((item, index) => (
            <tr key={index} className="group hover:bg-gray-50">
              <td className="sticky left-0 z-10 bg-white group-hover:bg-gray-50 px-4 py-3 whitespace-nowrap text-sm text-gray-500 shadow-[1px_0_0_#e5e7eb]">
                {/* Shows a dash when this user has nothing to do on the row */}
                <div className="flex gap-2 empty:before:content-['—'] empty:before:text-gray-300">
                  {item.status === 'Pending HOD' && (
                    // Admin has full access at every stage; otherwise the server says whether this user is the HOD who approves it
                    isAdmin || (typeof item.canHodAct === 'boolean'
                      ? item.canHodAct
                      : (user?.roles?.some(r => r.toLowerCase() === 'hod') || user?.role === 'hod'))
                  ) && (
                    <>
                      <button
                        onClick={() => handleLeaveAction(item, 'approve_hod')}
                        disabled={loading}
                        className={`px-3 py-1.5 text-xs text-white bg-amber-600 rounded-md hover:bg-amber-700 min-h-[36px] flex items-center justify-center ${loading ? 'opacity-75 cursor-not-allowed' : ''}`}
                      >
                        {loading && actionInProgress?.id === item.id && actionInProgress?.action === 'approve_hod' ? (
                          <span>Approving...</span>
                        ) : 'Approve HOD'}
                      </button>
                      <button
                        onClick={() => handleLeaveAction(item, 'reject')}
                        disabled={loading}
                        className={`px-3 py-1.5 text-xs text-white bg-red-600 rounded-md hover:bg-red-700 min-h-[36px] flex items-center justify-center ${loading ? 'opacity-75 cursor-not-allowed' : ''}`}
                      >
                        {loading && actionInProgress?.id === item.id && actionInProgress?.action === 'reject' ? (
                          <span>Rejecting...</span>
                        ) : 'Reject'}
                      </button>
                    </>
                  )}
                  {item.status === 'Pending HR' && (
                    (user?.roles?.some(r => r.toLowerCase() === 'hr') || user?.roles?.some(r => r.toLowerCase() === 'admin'))
                    || (user?.role === 'hr' || user?.role === 'admin')
                  ) && (
                    <>
                      <button
                        onClick={() => handleLeaveAction(item, 'approve_hr')}
                        disabled={loading}
                        className={`px-3 py-1.5 text-xs text-white bg-green-600 rounded-md hover:bg-green-700 min-h-[36px] flex items-center justify-center ${loading ? 'opacity-75 cursor-not-allowed' : ''}`}
                      >
                        {loading && actionInProgress?.id === item.id && actionInProgress?.action === 'approve_hr' ? (
                          <span>Approving...</span>
                        ) : 'Approve HR'}
                      </button>
                      <button
                        onClick={() => handleLeaveAction(item, 'reject')}
                        disabled={loading}
                        className={`px-3 py-1.5 text-xs text-white bg-red-600 rounded-md hover:bg-red-700 min-h-[36px] flex items-center justify-center ${loading ? 'opacity-75 cursor-not-allowed' : ''}`}
                      >
                        {loading && actionInProgress?.id === item.id && actionInProgress?.action === 'reject' ? (
                          <span>Rejecting...</span>
                        ) : 'Reject'}
                      </button>
                    </>
                  )}
                </div>
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.employeeCode}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.employeeName}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(item.startDate)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(item.endDate)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {item.days}
              </td>
              <td className="px-6 py-4 text-sm text-gray-500 min-w-[180px] max-w-xs whitespace-normal break-words">{item.remark}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.leaveType}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  item.status === 'Pending HOD'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                }`}>
                  {item.status}
                </span>
                {item.status === 'Pending HOD' && <HodLabel hodName={item.hodName} hodCode={item.hodCode} />}
              </td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan="9" className="px-6 py-12 text-center">
              <p className="text-gray-500">No pending leave requests found.</p>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  const renderApprovedLeavesTable = () => (
    <table className="min-w-full divide-y divide-white">
      <thead className="bg-gray-100 sticky top-0 z-20">
        <tr>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee Code</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">From</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">To</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Days</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Reason</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Leave Type</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-white">
        {tableLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} className="animate-pulse">
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-10"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-36"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-20"></div></td>
            </tr>
          ))
        ) : filteredApprovedLeaves.length > 0 ? (
          filteredApprovedLeaves.map((item, index) => (
            <tr key={index} className="hover:bg-white">
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.employeeCode}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.employeeName}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(item.startDate)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(item.endDate)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.days}</td>
              <td className="px-6 py-4 text-sm text-gray-500 min-w-[180px] max-w-xs whitespace-normal break-words">{item.remark}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.leaveType}</td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan="7" className="px-6 py-12 text-center">
              <p className="text-gray-500">No approved leave requests found.</p>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  const renderRejectedLeavesTable = () => (
    <table className="min-w-full divide-y divide-white">
      <thead className="bg-gray-100 sticky top-0 z-20">
        <tr>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee Code</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">From</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">To</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Days</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Reason</th>
          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Leave Type</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-white">
        {tableLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} className="animate-pulse">
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-24"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-16"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-10"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-36"></div></td>
              <td className="px-6 py-4"><div className="h-4 bg-gray-200 rounded w-20"></div></td>
            </tr>
          ))
        ) : filteredRejectedLeaves.length > 0 ? (
          filteredRejectedLeaves.map((item, index) => (
            <tr key={index} className="hover:bg-white">
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.employeeCode}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.employeeName}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(item.startDate)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(item.endDate)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.days}</td>
              <td className="px-6 py-4 text-sm text-gray-500 min-w-[180px] max-w-xs whitespace-normal break-words">{item.remark}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.leaveType}</td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan="7" className="px-6 py-12 text-center">
              <p className="text-gray-500">No rejected leave requests found.</p>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  const renderTable = () => {
    switch (activeTab) {
      case 'pending':
        return renderPendingLeavesTable();
      case 'approved':
        return renderApprovedLeavesTable();
      case 'rejected':
        return renderRejectedLeavesTable();
      default:
        return renderPendingLeavesTable();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700"
        >
          <Plus size={16} className="mr-2" />
          New Leave Request
        </button>
      </div>

      <div className="bg-white p-4 rounded-lg shadow flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0 md:space-x-4">
        <div className="flex flex-1 max-w-md">
          <div className="relative w-full">
            <input
              type="text"
              placeholder="Search by name or employee code..."
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-gray-500"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <Search size={20} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow">
        <div className="border-b border-gray-200">
          <nav className="flex -mb-px overflow-x-auto">
            <button
              onClick={() => setActiveTab('pending')}
              className={`py-3 px-4 sm:py-4 sm:px-6 whitespace-nowrap text-center border-b-2 font-medium text-sm ${activeTab === 'pending'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
            >
              Pending
            </button>
            <button
              onClick={() => setActiveTab('approved')}
              className={`py-3 px-4 sm:py-4 sm:px-6 whitespace-nowrap text-center border-b-2 font-medium text-sm ${activeTab === 'approved'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
            >
              Approved
            </button>
            <button
              onClick={() => setActiveTab('rejected')}
              className={`py-3 px-4 sm:py-4 sm:px-6 whitespace-nowrap text-center border-b-2 font-medium text-sm ${activeTab === 'rejected'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
            >
              Rejected
            </button>
          </nav>
        </div>

        <div className="p-3 sm:p-6">
          {/* Scrolls inside the box (both ways) so the side-scroll bar stays on screen */}
          <div className="overflow-auto max-h-[calc(100dvh-15rem)] min-h-[16rem] rounded-md border border-gray-100">
            {error ? (
              <div className="px-6 py-12 text-center">
                <p className="text-red-500">Error: {error}</p>
                <button
                  onClick={fetchLeaveData}
                  className="mt-2 px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
                >
                  Retry
                </button>
              </div>
            ) : (
              renderTable()
            )}
          </div>
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between mt-6 px-4 py-3 bg-white border-t border-gray-200 sm:px-6">
            <div className="flex flex-1 justify-between sm:hidden">
              <button
                onClick={() => handlePageChange(pagination.page - 1)}
                disabled={pagination.page === 1}
                className="relative inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                onClick={() => handlePageChange(pagination.page + 1)}
                disabled={pagination.page === pagination.totalPages}
                className="relative ml-3 inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
            <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
              <div>
                <p className="text-sm text-gray-700">
                  Showing <span className="font-medium">{(pagination.page - 1) * pagination.limit + 1}</span> to <span className="font-medium">{Math.min(pagination.page * pagination.limit, pagination.total)}</span> of{' '}
                  <span className="font-medium">{pagination.total}</span> results
                </p>
              </div>
              <div>
                <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
                  <button
                    onClick={() => handlePageChange(pagination.page - 1)}
                    disabled={pagination.page === 1}
                    className="relative inline-flex items-center rounded-l-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50"
                  >
                    <span className="sr-only">Previous</span>
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>

                  {[...Array(Math.min(5, pagination.totalPages))].map((_, i) => {
                    let pageNum;
                    if (pagination.totalPages <= 5) {
                      pageNum = i + 1;
                    } else if (pagination.page <= 3) {
                      pageNum = i + 1;
                    } else if (pagination.page >= pagination.totalPages - 2) {
                      pageNum = pagination.totalPages - 4 + i;
                    } else {
                      pageNum = pagination.page - 2 + i;
                    }

                    return (
                      <button
                        key={pageNum}
                        onClick={() => handlePageChange(pageNum)}
                        className={`relative inline-flex items-center px-4 py-2 text-sm font-semibold ${pagination.page === pageNum
                          ? 'z-10 bg-indigo-600 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600'
                          : 'text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0'
                          }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                  <button
                    onClick={() => handlePageChange(pagination.page + 1)}
                    disabled={pagination.page === pagination.totalPages}
                    className="relative inline-flex items-center rounded-r-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50"
                  >
                    <span className="sr-only">Next</span>
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </nav>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal for new leave request */}
      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-lg w-full max-w-md max-h-[90vh] overflow-y-auto scrollbar-hide">
            <div className="flex justify-between items-center p-6 border-b sticky top-0 bg-white z-10">
              <h3 className="text-lg font-medium">New Leave Request</h3>
              <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-gray-700">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Employee Name *</label>
                {!canPickEmployee ? (
                  <input
                    type="text"
                    name="employeeName"
                    value={formData.employeeName}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
                    readOnly
                  />
                ) : (
                  <SearchableEmployeeSelect
                    employees={requestableEmployees.map(e => ({ ...e, employee_id: e.id, employee_code: e.employeeCode }))}
                    selectedEmployeeId={formData.employeeId}
                    onSelect={(emp) => emp && handleEmployeeChange(emp.name, emp.id ?? emp.employee_id)}
                    searchBy="both"
                    placeholder="Search by employee code or name..."
                  />
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Employee Code</label>
                <input
                  type="text"
                  name="employeeCode"
                  value={formData.employeeCode}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
                  readOnly
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <input
                  type="text"
                  name="department"
                  value={formData.department}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 bg-gray-100 focus:outline-none"
                  readOnly
                />
              </div>

              {formData.employeeId && (
                <ApprovalChainInfo employeeId={formData.employeeId} onCanRaise={setCanRaise} />
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Leave Type *</label>
                <select
                  name="leaveType"
                  value={formData.leaveType}
                  onChange={handleInputChange}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  required
                >
                  <option value="">Select Leave Type</option>
                  {leaveTypes.map((type, idx) => (
                    <option key={idx} value={type.leaveName}>{type.leaveName}</option>
                  ))}
                  {leaveTypes.length > 0 && !leaveTypes.some(t => t.leaveCode === 'NL') && (
                    <option value="Normal Leave">Normal Leave</option>
                  )}
                  {leaveTypes.length === 0 && (
                    <>
                      <option value="Normal Leave">Normal Leave</option>
                      <option value="Earned Leave">Earned Leave</option>
                      <option value="Casual Leave">Casual Leave</option>
                      <option value="Sick Leave">Sick Leave</option>
                    </>
                  )}
                </select>
                {formData.leaveCode === 'NL' && formData.employeeId && (
                  <NormalLeaveBalance employeeId={formData.employeeId} year={(formData.fromDate ? leaveYearOf(formData.fromDate) : undefined)} requestedDays={(formData.fromDate && formData.toDate ? Math.round((new Date(formData.toDate) - new Date(formData.fromDate)) / 86400000) + 1 : 0)} />
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">From Date *</label>
                  <input
                    type="date"
                    name="fromDate"
                    value={formData.fromDate}
                    onChange={handleInputChange}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">To Date *</label>
                  <input
                    type="date"
                    name="toDate"
                    value={formData.toDate}
                    onChange={handleInputChange}
                    min={formData.fromDate}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              {formData.fromDate && formData.toDate && (
                <div className="bg-blue-50 p-3 rounded-lg">
                  <p className="text-sm text-blue-800">
                    Total Days: <span className="font-semibold">{calculateDays(formData.fromDate, formData.toDate)}</span>
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Reason *</label>
                <textarea
                  name="reason"
                  value={formData.reason}
                  onChange={handleInputChange}
                  rows={3}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Please provide reason for leave..."
                  required
                />
              </div>

              <div className="flex justify-end space-x-2 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 text-white bg-indigo-600 rounded-md hover:bg-indigo-700 min-h-[42px] flex items-center justify-center ${submitting || !canRaise ? 'opacity-75 cursor-not-allowed' : ''
                    }`}
                  disabled={submitting || !canRaise}
                  title={!canRaise ? "You are not this employee's admin" : undefined}
                >
                  {submitting ? (
                    <div className="flex items-center">
                      <svg
                        className="animate-spin h-4 w-4 text-white mr-2"
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      <span>Submitting...</span>
                    </div>
                  ) : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LeaveManagement;