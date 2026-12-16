import React, { useState, useEffect, useMemo } from "react";
import {
  Clock, Plus, Search, CheckCircle2, XCircle, AlertCircle, 
  Calendar, User, Building2, Filter, Eye, Check, X, ShieldCheck, ChevronRight, Pencil
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../lib/api";
import useAuthStore from "../store/authStore";
import { HodLabel, ApprovalChainInfo } from "../components/HodInfo";
import SearchableEmployeeSelect from "../components/SearchableEmployeeSelect";
import { fmtDate, fmtDateTime } from '../lib/dateFormat';

const IST = "Asia/Kolkata";

// "YYYY-MM-DD" + n days, without going through the browser's timezone
const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// IST start/end timestamps for an OT slot; an end time at or before the start is the next day (night OT)
const otSlot = (workDate, fromTime, toTime) => ({
  startDate: `${workDate}T${fromTime}:00+05:30`,
  endDate: `${toTime <= fromTime ? addDays(workDate, 1) : workDate}T${toTime}:00+05:30`,
});

// Stored timestamp → IST "YYYY-MM-DD" / "HH:mm" for form inputs
const istDate = (v) => new Date(v).toLocaleDateString("en-CA", { timeZone: IST });
const istTime = (v) => new Date(v).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: IST });

// Punch text from the API is IST wall clock "YYYY-MM-DD HH:mm"; flag a punch on the next day
const formatPunch = (punch, workDate) => {
  if (!punch) return null;
  const [d, t] = punch.split(" ");
  const [h, m] = t.split(":").map(Number);
  const time = `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
  return workDate && d !== istDate(workDate) ? `${time} (+1)` : time;
};

// Total minutes worked on the OT day (sum of all paired attendance sessions) → "7h 54m"
const formatWorked = (mins) => {
  const n = Number(mins);
  if (mins == null || !Number.isFinite(n) || n <= 0) return null;
  return `${Math.floor(n / 60)}h ${String(n % 60).padStart(2, "0")}m`;
};

const OvertimeManagement = () => {
  const { user, isAdmin, isHR, isHOD } = useAuthStore();
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: IST });

  const [loading, setLoading] = useState(false);
  const [requests, setRequests] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [activeTab, setActiveTab] = useState("All"); // "All" | "Pending HOD" | "Pending HR" | "Approved" | "Rejected"
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDept, setSelectedDept] = useState("All");

  // Modal states
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // False when the logged-in user is not allowed to raise for the selected employee (see ApprovalChainInfo)
  const [canRaise, setCanRaise] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  // HR edit modal state
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Approval modal state
  const [approvalModal, setApprovalModal] = useState({
    isOpen: false,
    requestId: null,
    role: null, // "HOD" | "HR"
    action: null, // "APPROVE" | "REJECT"
    comment: "",
    bulk: null, // [{ id, role }] when approving/rejecting several selected requests at once
  });
  const [processingApproval, setProcessingApproval] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  // Overtime Form State
  const [formData, setFormData] = useState({
    employeeId: user?.employeeId || "",
    employeeName: user?.name || user?.candidateName || "",
    employeeCode: user?.biometricEmployeeCode || user?.employeeCode || "",
    department: user?.departmentName || "",
    hodName: "",
    workDate: todayStr,
    fromTime: "18:00",
    toTime: "21:30",
    hours: "3.5",
    reason: "",
  });

  // Calculate OT Hours dynamically based on fromTime and toTime
  const calculateHours = (from, to) => {
    if (!from || !to) return "0.0";
    const [h1, m1] = from.split(":").map(Number);
    const [h2, m2] = to.split(":").map(Number);
    let diffMinutes = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (diffMinutes < 0) {
      diffMinutes += 24 * 60; // Overnight shift
    }
    const calc = Math.max(0, (diffMinutes / 60)).toFixed(2);
    return calc;
  };

  const handleTimeChange = (field, val) => {
    const updated = { ...formData, [field]: val };
    const computed = calculateHours(
      field === "fromTime" ? val : formData.fromTime,
      field === "toTime" ? val : formData.toTime
    );
    updated.hours = computed;
    setFormData(updated);
  };

  // Fetch Requests & Employee Data
  const loadData = async () => {
    setLoading(true);
    try {
      const [compRes, empRes] = await Promise.all([
        api.get("/compensation"),
        api.get("/employees"),
      ]);

      const rawList = Array.isArray(compRes?.data) ? compRes.data : (Array.isArray(compRes) ? compRes : []);
      setRequests(rawList);

      const rawEmps = Array.isArray(empRes?.data) ? empRes.data : (Array.isArray(empRes) ? empRes : []);
      setEmployees(rawEmps);

      // Auto-populate current employee's details in form if available
      const currentEmp = rawEmps.find(e => Number(e.id) === Number(user?.employeeId)) ||
        rawEmps.find(e => e.biometricEmployeeCode === user?.biometricEmployeeCode);

      if (currentEmp) {
        setFormData(prev => ({
          ...prev,
          employeeId: currentEmp.id,
          employeeName: currentEmp.candidateName || user?.name || "",
          employeeCode: currentEmp.biometricEmployeeCode || "",
          department: currentEmp.departmentName || "",
          hodName: currentEmp.hodName || "",
        }));
      }
    } catch (err) {
      console.error("Error loading overtime data:", err);
      toast.error("Failed to load overtime requests");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered List
  const filteredRequests = useMemo(() => {
    return requests.filter(req => {
      const matchesSearch =
        !searchTerm ||
        (req.employeeName || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (req.biometricEmployeeCode || req.employeeCode || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (req.compensationNumber || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (req.reason || "").toLowerCase().includes(searchTerm.toLowerCase());

      const matchesDept =
        selectedDept === "All" || req.departmentName === selectedDept || req.department === selectedDept;

      const matchesStatus =
        activeTab === "All" ||
        (activeTab === "Pending HOD" && req.status === "Pending HOD") ||
        (activeTab === "Pending HR" && req.status === "Pending HR") ||
        (activeTab === "Approved" && req.status === "Approved") ||
        (activeTab === "Rejected" && req.status === "Rejected");

      return matchesSearch && matchesDept && matchesStatus;
    });
  }, [requests, searchTerm, selectedDept, activeTab]);

  // Statistics
  const stats = useMemo(() => {
    let total = requests.length;
    let pendingHOD = 0;
    let pendingHR = 0;
    let approved = 0;
    let rejected = 0;
    let totalHours = 0;

    requests.forEach(r => {
      if (r.status === "Pending HOD") pendingHOD++;
      else if (r.status === "Pending HR") pendingHR++;
      else if (r.status === "Approved") {
        approved++;
        totalHours += Number(r.hours || 0);
      } else if (r.status === "Rejected") rejected++;
    });

    return { total, pendingHOD, pendingHR, approved, rejected, totalHours: totalHours.toFixed(1) };
  }, [requests]);

  // Departments
  const departments = useMemo(() => {
    const set = new Set();
    requests.forEach(r => {
      if (r.departmentName) set.add(r.departmentName);
    });
    return Array.from(set);
  }, [requests]);

  // Admin/HR picks which employee the OT request is for (null = back to themselves)
  const selfEmp = employees.find(e => Number(e.id) === Number(user?.employeeId)) ||
    employees.find(e => e.biometricEmployeeCode && e.biometricEmployeeCode === user?.biometricEmployeeCode);
  const selfEmpId = selfEmp?.id ?? user?.employeeId;

  // Employees this user is the assigned admin of (admin & HOD sheet), with their assigned HOD.
  // Fetched separately because /employees only returns oneself to an Employee login.
  const [scopeEmployees, setScopeEmployees] = useState([]);
  useEffect(() => {
    api.get("/leaves/approval-scope")
      .then((r) => {
        const list = r?.data?.employees || [];
        setScopeEmployees(list.map(e => ({
          id: e.id,
          candidateName: e.name,
          biometricEmployeeCode: e.employeeCode,
          employeeCode: e.employeeCode,
          departmentId: e.departmentId,
          departmentName: e.department,
          hodName: e.hodName,
          hodCode: e.hodCode,
        })));
      })
      .catch(() => {});
  }, []);
  // Picker: yourself, employees you are the assigned admin of, and (Admin login) the departments you head
  const requestableEmployees = (() => {
    const mappedIds = new Set(scopeEmployees.map(e => Number(e.id)));
    const others = employees.filter(e =>
      !mappedIds.has(Number(e.id)) && (
        Number(e.id) === Number(user?.employeeId) ||
        (isAdmin && (user?.headedDepartments || []).some(h => String(h.id) === String(e.departmentId) || h.name === e.departmentName))));
    return [...others, ...scopeEmployees];
  })();

  const handlePickEmployee = (picked) => {
    const emp = picked || selfEmp;
    if (!emp) return;
    setFormData(prev => ({
      ...prev,
      employeeId: emp.id,
      employeeName: emp.candidateName || "",
      employeeCode: emp.biometricEmployeeCode || "",
      department: emp.departmentName || "",
      hodName: emp.hodName || "",
      hodCode: emp.hodCode || "",
    }));
  };

  // Submit Overtime Request
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.employeeId) {
      toast.error("Please select an employee");
      return;
    }
    if (!formData.reason.trim()) {
      toast.error("Please provide a valid work description / reason");
      return;
    }
    if (Number(formData.hours) <= 0) {
      toast.error("Total OT hours must be greater than 0");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        employeeId: formData.employeeId,
        workDate: formData.workDate,
        ...otSlot(formData.workDate, formData.fromTime, formData.toTime),
        hours: formData.hours,
        compensationType: "Overtime Allowance",
        reason: formData.reason,
      };

      const res = await api.post("/compensation", payload);
      if (res.success || res.data) {
        toast.success("Overtime request submitted successfully!");
        setShowApplyModal(false);
        setFormData(prev => ({
          ...prev,
          workDate: todayStr,
          fromTime: "18:00",
          toTime: "21:30",
          hours: "3.5",
          reason: "",
        }));
        loadData();
      }
    } catch (err) {
      console.error("Failed to submit overtime request:", err);
      toast.error(err.message || "Failed to submit request");
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (req) => {
    setEditForm({
      id: req.id,
      ref: req.compensationNumber || `OT-${req.id}`,
      employeeName: req.employeeName,
      workDate: req.workDate ? istDate(req.workDate) : todayStr,
      fromTime: req.startDate ? istTime(req.startDate) : "18:00",
      toTime: req.endDate ? istTime(req.endDate) : "21:30",
      hours: Number(req.hours || 0).toFixed(2),
      reason: req.reason || "",
    });
  };

  const handleEditTimeChange = (field, val) => {
    const updated = { ...editForm, [field]: val };
    updated.hours = calculateHours(updated.fromTime, updated.toTime);
    setEditForm(updated);
  };

  // HR/Admin saves corrections to an OT request
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editForm.reason.trim()) {
      toast.error("Please provide a valid work description / reason");
      return;
    }
    if (Number(editForm.hours) <= 0) {
      toast.error("Total OT hours must be greater than 0");
      return;
    }

    setSavingEdit(true);
    try {
      const res = await api.patch(`/compensation/${editForm.id}`, {
        workDate: editForm.workDate,
        ...otSlot(editForm.workDate, editForm.fromTime, editForm.toTime),
        hours: editForm.hours,
        reason: editForm.reason,
      });
      if (res.success || res.data) {
        toast.success("Overtime request updated");
        setEditForm(null);
        loadData();
      }
    } catch (err) {
      console.error("Failed to update overtime request:", err);
      toast.error(err.message || "Failed to update request");
    } finally {
      setSavingEdit(false);
    }
  };

  // Which approval stage this user can act on for a request ("HOD" | "HR" | null) — same rules as the row buttons
  const stageFor = (req) => {
    const isOwnRequest = Number(req.employeeId) === Number(user?.employeeId) || req.biometricEmployeeCode === user?.biometricEmployeeCode;
    // Server says whether this user is the HOD who approves this request (assigned or department HOD)
    // Admin has full access: approves/rejects both the HOD and the HR stage of any request
    const canHodApprove = (isAdmin && req.status === "Pending HOD") || (typeof req.canHodAct === "boolean"
      ? req.canHodAct
      : isHOD && req.status === "Pending HOD" && !isOwnRequest);
    if (canHodApprove) return "HOD";
    if ((isHR || isAdmin) && req.status === "Pending HR" && (isAdmin || !isOwnRequest)) return "HR";
    return null;
  };

  // Bulk selection: only requests visible with the current filters that this user can act on
  const selectableRequests = useMemo(() => filteredRequests.filter(r => stageFor(r)), [filteredRequests, user, isAdmin, isHR, isHOD]);
  const selectedRequests = selectableRequests.filter(r => selectedIds.has(r.id));
  const allSelected = selectableRequests.length > 0 && selectedRequests.length === selectableRequests.length;
  const toggleSelect = (id) => setSelectedIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const toggleSelectAll = () => setSelectedIds(allSelected ? new Set() : new Set(selectableRequests.map(r => r.id)));
  const openBulkModal = (action) => setApprovalModal({
    isOpen: true, requestId: null, role: null, action, comment: "",
    bulk: selectedRequests.map(r => ({ id: r.id, role: stageFor(r) })),
  });
  const closeApprovalModal = () => setApprovalModal({ isOpen: false, requestId: null, role: null, action: null, comment: "", bulk: null });

  // Approve / reject all selected requests, one by one through the same endpoints as a single approval
  const handleBulkApproval = async () => {
    const { bulk, action, comment } = approvalModal;
    const label = action === "APPROVE" ? "approv" : "reject";
    setProcessingApproval(true);
    const toastId = toast.loading(`Processing ${bulk.length} request(s)...`);
    let done = 0;
    const failed = [];
    for (const item of bulk) {
      try {
        await api.patch(`/compensation/${item.id}/${item.role === "HOD" ? "hod" : "hr"}-approval`, { action, comment: comment || undefined });
        done++;
      } catch (err) {
        const req = requests.find(r => r.id === item.id);
        failed.push(`${req?.compensationNumber || `OT-${item.id}`}: ${err.message || "failed"}`);
      }
    }
    toast.dismiss(toastId);
    if (done) toast.success(`${done} request(s) ${label}ed successfully!`);
    if (failed.length) toast.error(`${failed.length} failed — ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? "…" : ""}`, { duration: 8000 });
    setProcessingApproval(false);
    setSelectedIds(new Set());
    closeApprovalModal();
    loadData();
  };

  // Process Approval / Rejection
  const handleProcessApproval = async () => {
    if (processingApproval) return;
    if (approvalModal.bulk?.length) return handleBulkApproval();
    const { requestId, role, action, comment } = approvalModal;
    if (!requestId || !role || !action) return;

    setProcessingApproval(true);
    const toastId = toast.loading(`Processing ${action === "APPROVE" ? "approval" : "rejection"}...`);
    try {
      const endpoint = role === "HOD" 
        ? `/compensation/${requestId}/hod-approval` 
        : `/compensation/${requestId}/hr-approval`;

      const res = await api.patch(endpoint, {
        action: action,
        comment: comment || undefined,
      });

      if (res.success || res.data) {
        toast.dismiss(toastId);
        toast.success(`Request ${action === "APPROVE" ? "Approved" : "Rejected"} successfully!`);
        closeApprovalModal();
        loadData();
      }
    } catch (err) {
      toast.dismiss(toastId);
      console.error("Approval error:", err);
      toast.error(err.message || "Approval action failed");
    } finally {
      setProcessingApproval(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-200 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Clock className="text-indigo-600 w-7 h-7" />
            Overtime (OT) Management
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Submit, approve, and track employee extra working hours with 2-level HOD & HR verification.
          </p>
        </div>

        <button
          onClick={() => setShowApplyModal(true)}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium transition-all flex items-center gap-2 shadow-sm text-sm"
        >
          <Plus size={18} />
          Apply Overtime
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Requests</div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{stats.total}</div>
        </div>

        <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200 shadow-sm">
          <div className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Pending HOD</div>
          <div className="text-2xl font-bold text-amber-900 mt-1">{stats.pendingHOD}</div>
        </div>

        <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200 shadow-sm">
          <div className="text-xs font-semibold text-blue-700 uppercase tracking-wider">Pending HR</div>
          <div className="text-2xl font-bold text-blue-900 mt-1">{stats.pendingHR}</div>
        </div>

        <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200 shadow-sm">
          <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Approved</div>
          <div className="text-2xl font-bold text-emerald-900 mt-1">{stats.approved}</div>
        </div>

        <div className="bg-purple-50/60 p-4 rounded-xl border border-purple-200 shadow-sm col-span-2 md:col-span-1">
          <div className="text-xs font-semibold text-purple-700 uppercase tracking-wider">Approved OT Hours</div>
          <div className="text-2xl font-bold text-purple-900 mt-1">{stats.totalHours} <span className="text-xs font-normal">hrs</span></div>
        </div>
      </div>

      {/* Toolbar & Filters */}
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm space-y-4">
        {/* Search */}
        <div className="relative w-full">
          <input
            type="text"
            placeholder="Search by employee name, code, OT number, or reason..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
        </div>

        {/* Tabs & Dept Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
            {["All", "Pending HOD", "Pending HR", "Approved", "Rejected"].map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  activeTab === tab
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-xl">
            <Filter size={14} className="text-gray-500 shrink-0" />
            <span className="text-xs font-semibold text-gray-500 shrink-0">Department:</span>
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="bg-transparent border-0 text-xs font-semibold text-gray-800 focus:outline-none cursor-pointer"
            >
              <option value="All">All Departments</option>
              {departments.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Bulk action bar (shown when OT requests are ticked) */}
      {selectedRequests.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 px-4 py-3 rounded-2xl">
          <span className="text-sm font-semibold text-indigo-900">
            {selectedRequests.length} request(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openBulkModal("APPROVE")}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <Check size={14} /> Approve Selected
            </button>
            <button
              onClick={() => openBulkModal("REJECT")}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <X size={14} /> Reject Selected
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-2 text-xs font-medium text-gray-600 hover:bg-white rounded-xl"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table Panel */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
            <p className="text-xs text-gray-500 font-medium">Loading overtime records...</p>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="text-center py-16 px-4">
            <Clock className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-gray-900">No Overtime Requests Found</h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
              There are no overtime records matching your search or filter criteria.
            </p>
          </div>
        ) : (
          <div className="overflow-auto max-h-[calc(100dvh-16rem)] min-h-[16rem]">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase font-semibold text-[11px] tracking-wider sticky top-0 z-20">
                <tr>
                  <th className="sticky left-0 z-20 bg-gray-50 py-3 px-4 shadow-[1px_0_0_#e5e7eb]">
                    <div className="flex items-center gap-2">
                      {selectableRequests.length > 0 && (
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                          className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          title="Select all requests you can approve/reject"
                        />
                      )}
                      Actions
                    </div>
                  </th>
                  <th className="py-3 px-4">OT Ref.</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Work Date</th>
                  <th className="py-3 px-4 text-center">Punch In</th>
                  <th className="py-3 px-4 text-center">Punch Out</th>
                  <th className="py-3 px-4 text-center">Total Working Hours</th>
                  <th className="py-3 px-4 text-center">Time Slot</th>
                  <th className="py-3 px-4 text-center">Hours</th>
                  <th className="py-3 px-4">Reason / Work</th>
                  <th className="py-3 px-4 text-center">HOD Status</th>
                  <th className="py-3 px-4 text-center">HR Status</th>
                  <th className="py-3 px-4 text-center">Overall Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRequests.map((req) => {
                  const workDateFormatted = req.workDate 
                    ? fmtDate(req.workDate)
                    : "—";

                  const startFormatted = req.startDate ? new Date(req.startDate).toLocaleTimeString("en-IN", { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: IST }) : "—";
                  const endFormatted = req.endDate ? new Date(req.endDate).toLocaleTimeString("en-IN", { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: IST }) : "—";

                  const isEmpHR = isHR || isAdmin;
                  const isOwnRequest = Number(req.employeeId) === Number(user?.employeeId) || req.biometricEmployeeCode === user?.biometricEmployeeCode;
                  const stage = stageFor(req);
                  const canHodApprove = stage === "HOD";
                  const canHrApprove = stage === "HR";
                  const canHrEdit = isEmpHR && (isAdmin || !isOwnRequest);
                  const punchInText = formatPunch(req.punchIn, req.workDate);
                  const punchOutText = formatPunch(req.punchOut, req.workDate);

                  return (
                    <tr key={req.id} className="group hover:bg-gray-50 transition-colors">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-gray-50 py-3 px-4 whitespace-nowrap shadow-[1px_0_0_#e5e7eb]">
                        <div className="flex items-center gap-1.5">
                          {selectableRequests.length > 0 && (
                            <input
                              type="checkbox"
                              checked={!!stage && selectedIds.has(req.id)}
                              disabled={!stage}
                              onChange={() => toggleSelect(req.id)}
                              className="w-4 h-4 mr-1 accent-indigo-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-30"
                              title={stage ? `Select for bulk ${stage} approval` : "Nothing to approve here"}
                            />
                          )}
                          {canHodApprove && (
                            <>
                              <button
                                onClick={() => setApprovalModal({ isOpen: true, requestId: req.id, role: "HOD", action: "APPROVE", comment: "", bulk: null })}
                                className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition-colors"
                                title="HOD Approve"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                onClick={() => setApprovalModal({ isOpen: true, requestId: req.id, role: "HOD", action: "REJECT", comment: "", bulk: null })}
                                className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg transition-colors"
                                title="HOD Reject"
                              >
                                <X size={14} />
                              </button>
                            </>
                          )}

                          {canHrApprove && (
                            <>
                              <button
                                onClick={() => setApprovalModal({ isOpen: true, requestId: req.id, role: "HR", action: "APPROVE", comment: "", bulk: null })}
                                className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition-colors"
                                title="HR Final Approve"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                onClick={() => setApprovalModal({ isOpen: true, requestId: req.id, role: "HR", action: "REJECT", comment: "", bulk: null })}
                                className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg transition-colors"
                                title="HR Reject"
                              >
                                <X size={14} />
                              </button>
                            </>
                          )}

                          {canHrEdit && (
                            <button
                              onClick={() => openEdit(req)}
                              className="p-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg transition-colors"
                              title="Edit OT (HR)"
                            >
                              <Pencil size={14} />
                            </button>
                          )}

                          <button
                            onClick={() => { setSelectedRequest(req); setShowDetailsModal(true); }}
                            className="p-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg transition-colors"
                            title="View Details"
                          >
                            <Eye size={14} />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                        {req.compensationNumber || `OT-${req.id}`}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-gray-900">{req.employeeName || req.candidateName}</div>
                        <div className="text-[11px] font-mono text-gray-400">{req.biometricEmployeeCode || req.employeeCode}</div>
                      </td>
                      <td className="py-3 px-4 text-gray-600 whitespace-nowrap">
                        {req.departmentName || req.department || "—"}
                      </td>
                      <td className="py-3 px-4 text-gray-700 whitespace-nowrap font-medium">
                        {workDateFormatted}
                        {req.isWeeklyOff && (
                          <div className="mt-1">
                            <span className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-700 border border-purple-200" title={`Employee's weekly off (${req.weeklyOffDay}) — came and worked on this day`}>
                              WEEKLY OFF
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-emerald-700 whitespace-nowrap">
                        {punchInText || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-rose-700 whitespace-nowrap">
                        {punchOutText || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap" title="Worked time from attendance + approved/requested OT hours">
                        {(() => {
                          const worked = Number(req.workedMinutes) > 0 ? Number(req.workedMinutes) : 0;
                          const otMins = Math.round(Number(req.hours || 0) * 60);
                          return (
                            <>
                              <div className="font-mono font-bold text-gray-900">{formatWorked(worked + otMins) || "—"}</div>
                              <div className="text-[10px] text-gray-500">
                                Worked {formatWorked(worked) || "—"} + OT {formatWorked(otMins) || "0h 00m"}
                              </div>
                            </>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-gray-600 whitespace-nowrap">
                        {startFormatted} – {endFormatted}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-indigo-900 whitespace-nowrap">
                        {Number(req.hours || 0).toFixed(1)} hrs
                      </td>
                      <td className="py-3 px-4 max-w-[200px] truncate text-gray-600" title={req.reason}>
                        {req.reason}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          req.hodStatus === "Approved" 
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200" 
                            : req.hodStatus === "Rejected"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}>
                          {req.hodStatus || "Pending"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          req.hrStatus === "Approved" 
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200" 
                            : req.hrStatus === "Rejected"
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}>
                          {req.hrStatus || "Pending"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          req.status === "Approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : req.status === "Rejected"
                            ? "bg-rose-100 text-rose-800"
                            : req.status === "Pending HR"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-amber-100 text-amber-800"
                        }`}>
                          {req.status}
                        </span>
                        {req.status === "Pending HOD" && <HodLabel hodName={req.assignedHodName} hodCode={req.assignedHodCode} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Apply Overtime Modal */}
      {showApplyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] border border-gray-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 bg-gray-50 shrink-0">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-bold text-gray-900">New Overtime Request</h3>
              </div>
              <button
                onClick={() => setShowApplyModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              {(isAdmin || scopeEmployees.length > 0) && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Employee *</label>
                  <SearchableEmployeeSelect
                    employees={requestableEmployees}
                    selectedEmployeeId={formData.employeeId}
                    onSelect={handlePickEmployee}
                    searchBy="both"
                    placeholder="Search by employee name or code..."
                  />
                </div>
              )}

              {/* Auto-filled Employee Details */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                <div>
                  <span className="text-gray-500 block">Employee:</span>
                  <span className="font-semibold text-gray-900">{formData.employeeName || "—"} ({formData.employeeCode || "—"})</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Department:</span>
                  <span className="font-semibold text-gray-900">{formData.department || "—"}</span>
                </div>
                <div className="col-span-2 pt-1 border-t border-gray-200/60">
                  <span className="text-gray-500 block">Approval Route:</span>
                  <span className="font-medium text-indigo-700">HOD Verification ➔ HR Final Approval</span>
                </div>
              </div>

              {/* Admin (raises) -> HOD (approves) -> HR for the employee this OT is for */}
              <ApprovalChainInfo employeeId={formData.employeeId} onCanRaise={setCanRaise} />

              {/* OT Date */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Overtime Date *</label>
                <input
                  type="date"
                  max={todayStr}
                  value={formData.workDate}
                  onChange={(e) => setFormData({ ...formData, workDate: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              {/* Time Slot (From Time & To Time) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Start Time (From) *</label>
                  <input
                    type="time"
                    value={formData.fromTime}
                    onChange={(e) => handleTimeChange("fromTime", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">End Time (To) *</label>
                  <input
                    type="time"
                    value={formData.toTime}
                    onChange={(e) => handleTimeChange("toTime", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              {/* Computed Hours Summary */}
              <div className="flex items-center justify-between p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl text-xs">
                <span className="text-indigo-900 font-medium">Calculated OT Duration:</span>
                <span className="font-mono font-bold text-indigo-700 text-sm">{formData.hours} Hours</span>
              </div>

              {/* Reason */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Work Description / Reason *</label>
                <textarea
                  rows={3}
                  placeholder="Describe the overtime work completed..."
                  value={formData.reason}
                  onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              </div>

              {/* Buttons stay visible below the scrolling fields */}
              <div className="shrink-0 px-4 sm:px-6 py-3 bg-white flex flex-wrap items-center justify-end gap-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowApplyModal(false)}
                  className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !canRaise}
                  title={!canRaise ? "You are not this employee's admin" : undefined}
                  className={`px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-all flex items-center gap-1.5 ${
                    submitting || !canRaise ? "opacity-70 cursor-not-allowed" : ""
                  }`}
                >
                  {submitting ? "Submitting..." : "Submit Overtime Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HR Edit Modal */}
      {editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] border border-gray-100">
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 bg-gray-50 shrink-0">
              <div className="flex items-center gap-2">
                <Pencil className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-bold text-gray-900">Edit Overtime — {editForm.ref}</h3>
              </div>
              <button
                onClick={() => setEditForm(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                <span className="text-gray-500 block">Employee:</span>
                <span className="font-semibold text-gray-900">{editForm.employeeName || "—"}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Overtime Date *</label>
                <input
                  type="date"
                  value={editForm.workDate}
                  onChange={(e) => setEditForm({ ...editForm, workDate: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Start Time (From) *</label>
                  <input
                    type="time"
                    value={editForm.fromTime}
                    onChange={(e) => handleEditTimeChange("fromTime", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">End Time (To) *</label>
                  <input
                    type="time"
                    value={editForm.toTime}
                    onChange={(e) => handleEditTimeChange("toTime", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">OT Hours *</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  value={editForm.hours}
                  onChange={(e) => setEditForm({ ...editForm, hours: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
                <p className="text-[11px] text-gray-400 mt-1">Auto-calculated from the time slot; HR can adjust it.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Work Description / Reason *</label>
                <textarea
                  rows={3}
                  value={editForm.reason}
                  onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              </div>

              {/* Buttons stay visible below the scrolling fields */}
              <div className="shrink-0 px-4 sm:px-6 py-3 bg-white flex flex-wrap items-center justify-end gap-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditForm(null)}
                  className="px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className={`px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-all ${
                    savingEdit ? "opacity-70 cursor-not-allowed" : ""
                  }`}
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approval Confirmation Modal */}
      {approvalModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] border border-gray-100">
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="flex items-center gap-3">
                {approvalModal.action === "APPROVE" ? (
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <CheckCircle2 size={24} />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <XCircle size={24} />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {approvalModal.action === "APPROVE" ? "Approve" : "Reject"} {approvalModal.bulk?.length
                      ? `${approvalModal.bulk.length} Overtime Requests`
                      : "Overtime Request"}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {approvalModal.bulk?.length
                      ? [
                          approvalModal.bulk.filter(b => b.role === "HOD").length && `${approvalModal.bulk.filter(b => b.role === "HOD").length} at HOD stage`,
                          approvalModal.bulk.filter(b => b.role === "HR").length && `${approvalModal.bulk.filter(b => b.role === "HR").length} at HR stage`,
                        ].filter(Boolean).join(" · ")
                      : `Acting as ${approvalModal.role === "HOD" ? "Department HOD" : "HR Administrator"}`}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Optional Comment / Note:</label>
                <textarea
                  rows={2}
                  placeholder="Add any remarks for the record..."
                  value={approvalModal.comment}
                  onChange={(e) => setApprovalModal({ ...approvalModal, comment: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeApprovalModal}
                  disabled={processingApproval}
                  className="px-4 py-2 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-xl transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleProcessApproval}
                  disabled={processingApproval}
                  className={`px-5 py-2 text-xs font-semibold text-white rounded-xl shadow-sm transition-all disabled:opacity-60 ${
                    approvalModal.action === "APPROVE"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-rose-600 hover:bg-rose-700"
                  }`}
                >
                  {processingApproval ? "Processing..." : `Confirm ${approvalModal.action === "APPROVE" ? "Approval" : "Rejection"}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Details View Modal */}
      {showDetailsModal && selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] border border-gray-100">
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 bg-gray-50 shrink-0">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-bold text-gray-900">Overtime Request Details</h3>
              </div>
              <button
                onClick={() => setShowDetailsModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200/60 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1 min-h-0">
              <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200">
                <div>
                  <span className="text-gray-500 block">Reference No:</span>
                  <span className="font-mono font-bold text-indigo-700">{selectedRequest.compensationNumber || `OT-${selectedRequest.id}`}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Overall Status:</span>
                  <span className="font-bold text-gray-900">{selectedRequest.status}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Employee Name:</span>
                  <span className="font-semibold text-gray-900">{selectedRequest.employeeName}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Employee Code:</span>
                  <span className="font-mono font-semibold text-gray-900">{selectedRequest.biometricEmployeeCode || selectedRequest.employeeCode}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Work Date:</span>
                  <span className="font-semibold text-gray-900">
                    {selectedRequest.workDate ? fmtDate(selectedRequest.workDate) : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">Punch In / Out:</span>
                  <span className="font-mono font-semibold text-gray-900">
                    {formatPunch(selectedRequest.punchIn, selectedRequest.workDate) || "—"} / {formatPunch(selectedRequest.punchOut, selectedRequest.workDate) || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">Duration:</span>
                  <span className="font-mono font-bold text-indigo-700">{Number(selectedRequest.hours || 0).toFixed(1)} Hours</span>
                </div>
              </div>

              <div>
                <span className="text-gray-500 block mb-1 font-semibold">Work Description / Reason:</span>
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-800 leading-relaxed">
                  {selectedRequest.reason}
                </div>
              </div>

              {/* Approval Timeline */}
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-2">
                <span className="text-gray-500 block font-semibold">Approval History:</span>
                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span>HOD Review: <strong>{selectedRequest.hodStatus || "Pending"}</strong></span>
                  <span className="text-gray-400">
                    {selectedRequest.hodApprovedAt ? fmtDateTime(selectedRequest.hodApprovedAt) : ""}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-gray-200/60">
                  <span>HR Review: <strong>{selectedRequest.hrStatus || "Pending"}</strong></span>
                  <span className="text-gray-400">
                    {selectedRequest.hrApprovedAt ? fmtDateTime(selectedRequest.hrApprovedAt) : ""}
                  </span>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowDetailsModal(false)}
                  className="px-5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold rounded-xl transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OvertimeManagement;
