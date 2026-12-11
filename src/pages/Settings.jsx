import React, { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import {
  Plus, Search, Edit2, Trash2, X, User, Shield, Key, UserPlus, Eye, EyeOff,
  Award, Building, ChevronLeft, ChevronRight, Users, CheckCircle, Sliders,
  CheckSquare, Square, RotateCcw, Lock, Unlock, Layers, Check, Utensils, Download, QrCode, History, GitBranch
} from 'lucide-react';
import api from '../lib/api';
import SearchableEmployeeSelect from '../components/SearchableEmployeeSelect';
import ApproverMappingPanel from '../components/ApproverMappingPanel';
import { generateCanteenQrPdf } from '../lib/generateCanteenQrPdf';
import {
  SYSTEM_MODULES,
  ROLE_PAGE_PRESETS,
  getDefaultPagesForRole,
  getAllPagePaths,
  CANTEEN_FEATURES,
  CANTEEN_REPORT_FEATURES,
  normalizeCanteenPages,
} from '../data/pagePermissions';
import { fmtDateTime } from '../lib/dateFormat';

const ITEMS_PER_PAGE = 20;

const CANTEEN_PAGES = ['/canteen', '/canteen/scan'];
const CANTEEN_TOGGLE_PATHS = [...CANTEEN_FEATURES, ...CANTEEN_REPORT_FEATURES].map((f) => f.path);
const isCanteenPage = (p) => CANTEEN_TOGGLE_PATHS.includes(p) || p === '/report';
const featureLabel = (path) => [...CANTEEN_FEATURES, ...CANTEEN_REPORT_FEATURES].find((f) => f.path === path)?.label || path;

// Canteen + canteen report feature switches, shared by the employee and external Canteen Manager forms
const CanteenAccessToggles = ({ pages, onChange }) => {
  const allOn = CANTEEN_TOGGLE_PATHS.every((p) => pages.includes(p));

  const toggle = (path, on) => {
    let next = on ? [...pages, path] : pages.filter((p) => p !== path);
    // The dashboard holds the other canteen tabs, so switching it off switches them off too
    if (!on && path === '/canteen') next = next.filter((p) => !p.startsWith('/canteen/') || p === '/canteen/scan');
    if (!on && path === '/report/canteen') next = next.filter((p) => p !== '/report');
    onChange(normalizeCanteenPages(next));
  };

  const toggleAll = (on) => {
    onChange(on
      ? normalizeCanteenPages([...pages, ...CANTEEN_TOGGLE_PATHS])
      : pages.filter((p) => !isCanteenPage(p)));
  };

  const renderGroup = (title, features) => (
    <div>
      <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1.5">{title}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
        {features.map((f) => (
          <label key={f.path} className="flex items-start gap-2.5 text-sm font-medium text-gray-800 cursor-pointer">
            <input
              type="checkbox"
              checked={pages.includes(f.path)}
              onChange={(e) => toggle(f.path, e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              {f.label}
              {f.hint && <span className="block text-[11px] font-normal text-gray-500">{f.hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="block text-xs font-bold text-gray-700 uppercase tracking-wide">Feature Access</span>
        <label className="flex items-center gap-2 text-xs font-bold text-indigo-700 cursor-pointer">
          <input
            type="checkbox"
            checked={allOn}
            onChange={(e) => toggleAll(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
          />
          Select All
        </label>
      </div>
      {renderGroup('Canteen Management page (sidebar → Canteen Management)', CANTEEN_FEATURES)}
      {renderGroup('Reports & Analytics', CANTEEN_REPORT_FEATURES)}
    </div>
  );
};

const FeatureBadges = ({ pages }) => (
  <div className="flex flex-wrap gap-1.5 mt-1.5">
    {CANTEEN_TOGGLE_PATHS.map((path) => (
      <span
        key={path}
        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${pages.includes(path) ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400 line-through'}`}
      >
        {featureLabel(path)}
      </span>
    ))}
  </div>
);

const EMPTY_EXTERNAL = { name: '', mobile: '', companyName: '', password: '', pages: CANTEEN_PAGES };

const Settings = () => {
  const [users, setUsers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingDepts, setLoadingDepts] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [currentUser, setCurrentUser] = useState({
    id: null,
    username: '',
    password: '',
    name: '',
    role: 'Employee',
    employee_id: '',
    allowedPages: getDefaultPagesForRole('Employee'),
  });
  const [employeeSelectError, setEmployeeSelectError] = useState(false);

  // Top Tab Navigation state ('credentials' | 'hod' | 'roles')
  const [activeTab, setActiveTab] = useState('credentials');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  // HOD Assignment state
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [selectedHodEmpId, setSelectedHodEmpId] = useState('');
  const [assigningHod, setAssigningHod] = useState(false);

  // Role Management state
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [empRoles, setEmpRoles] = useState([]);
  const [selectedRoleToAssign, setSelectedRoleToAssign] = useState('Employee');
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [roleTabAllowedPages, setRoleTabAllowedPages] = useState([]);

  // Canteen Manager state
  const [selectedCanteenEmpId, setSelectedCanteenEmpId] = useState('');
  const [savingCanteen, setSavingCanteen] = useState(false);
  const [editingManager, setEditingManager] = useState(null);
  const [qrDeptFilter, setQrDeptFilter] = useState('');
  const [downloadingQrs, setDownloadingQrs] = useState(false);

  // HOD change history (audit)
  const [hodLogs, setHodLogs] = useState([]);
  const [hodLogDeptFilter, setHodLogDeptFilter] = useState('');

  // External (non-employee) Canteen Managers
  const [canteenMode, setCanteenMode] = useState('employee');
  const [externalUsers, setExternalUsers] = useState([]);
  const [loadingExternal, setLoadingExternal] = useState(true);
  const [newExternal, setNewExternal] = useState(EMPTY_EXTERNAL);
  const [editingExternal, setEditingExternal] = useState(null);

  useEffect(() => {
    fetchUsers();
    fetchEmployees();
    fetchDepartments();
    fetchExternalUsers();
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, activeTab]);

  const fetchEmployees = async () => {
    try {
      const result = await api.get('/employees/active');
      setEmployees(result.data || []);
    } catch (error) {
      console.error('Error fetching employees:', error);
      toast.error('Failed to fetch active employees');
    }
  };

  const fetchUsers = async () => {
    try {
      setLoadingUsers(true);
      const data = await api.get('/users');
      setUsers(data || []);
    } catch (error) {
      console.error('Error fetching users:', error);
      toast.error(error.message || 'Failed to fetch users');
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchExternalUsers = async () => {
    try {
      setLoadingExternal(true);
      const result = await api.get('/external-users');
      setExternalUsers(result.data || []);
    } catch (error) {
      console.error('Error fetching external users:', error);
      toast.error(error.message || 'Failed to fetch external users');
    } finally {
      setLoadingExternal(false);
    }
  };

  const fetchDepartments = async () => {
    try {
      setLoadingDepts(true);
      const result = await api.get('/departments');
      setDepartments(result.data || []);
      fetchHodLogs(); // HOD assign/remove also refreshes departments, so keep the history in step
    } catch (error) {
      console.error('Error fetching departments:', error);
      toast.error('Failed to fetch departments');
    } finally {
      setLoadingDepts(false);
    }
  };

  const fetchHodLogs = async () => {
    try {
      const result = await api.get('/departments/hod-logs');
      setHodLogs(result.data || []);
    } catch (error) {
      console.error('Error fetching HOD history:', error);
    }
  };

  const handleOpenAddModal = () => {
    const defaultRole = 'Employee';
    setCurrentUser({
      id: null,
      username: '',
      password: '',
      name: '',
      role: defaultRole,
      employee_id: '',
      allowedPages: getDefaultPagesForRole(defaultRole),
    });
    setIsEditing(false);
    setShowPassword(false);
    setEmployeeSelectError(false);
    setShowModal(true);
  };

  const handleOpenEditModal = (user) => {
    const rawPages = user.allowedPages || user.allowed_pages;
    const pages = Array.isArray(rawPages) && rawPages.length > 0
      ? rawPages
      : getDefaultPagesForRole(user.role || 'Employee');

    setCurrentUser({
      id: user.id,
      username: user.username,
      password: '', // do not prefill password for security
      name: user.name,
      role: user.role || 'Employee',
      employee_id: user.employee_id || '',
      allowedPages: pages,
    });
    setIsEditing(true);
    setShowPassword(false);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEmployeeSelectError(false);
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setCurrentUser(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  // Role change in modal automatically updates default toggles to that role
  const handleModalRoleChange = (newRole) => {
    setCurrentUser(prev => ({
      ...prev,
      role: newRole,
      allowedPages: getDefaultPagesForRole(newRole),
    }));
  };

  // Toggle individual page in modal
  const handleToggleModalPage = (pagePath) => {
    setCurrentUser(prev => {
      const current = prev.allowedPages || [];
      const updated = current.includes(pagePath)
        ? current.filter(p => p !== pagePath)
        : [...current, pagePath];
      return { ...prev, allowedPages: updated };
    });
  };

  // Toggle entire module in modal
  const handleToggleModalModule = (modulePages) => {
    const paths = modulePages.map(p => p.path);
    setCurrentUser(prev => {
      const current = prev.allowedPages || [];
      const allEnabled = paths.every(p => current.includes(p));
      const updated = allEnabled
        ? current.filter(p => !paths.includes(p))
        : Array.from(new Set([...current, ...paths]));
      return { ...prev, allowedPages: updated };
    });
  };

  const handleSelectAllModalPages = () => {
    setCurrentUser(prev => ({
      ...prev,
      allowedPages: getAllPagePaths(),
    }));
  };

  const handleDeselectAllModalPages = () => {
    setCurrentUser(prev => ({
      ...prev,
      allowedPages: [],
    }));
  };

  const handleResetModalPagesToDefault = () => {
    setCurrentUser(prev => ({
      ...prev,
      allowedPages: getDefaultPagesForRole(prev.role),
    }));
  };

  const handleSubmitUser = async (e) => {
    e.preventDefault();
    if (!isEditing && !currentUser.employee_id) {
      setEmployeeSelectError(true);
      toast.error('Please search and select an active employee');
      return;
    }
    setEmployeeSelectError(false);
    try {
      const payload = {
        ...currentUser,
        allowedPages: currentUser.allowedPages,
        allowed_pages: currentUser.allowedPages,
      };
      if (isEditing) {
        await api.put(`/users/${currentUser.id}`, payload);
        toast.success('User credentials and page access updated successfully');
      } else {
        await api.post('/users', payload);
        toast.success('User credentials and page access created successfully');
      }
      handleCloseModal();
      fetchUsers();
    } catch (error) {
      console.error('Error saving user:', error);
      toast.error(error.message || 'Failed to save user');
    }
  };

  const handleDeleteUser = async (id) => {
    if (window.confirm('Are you sure you want to disable login credentials for this employee?')) {
      try {
        await api.delete(`/users/${id}`);
        toast.success('User login credentials disabled successfully');
        fetchUsers();
      } catch (error) {
        console.error('Error deleting user:', error);
        toast.error(error.message || 'Failed to delete user');
      }
    }
  };

  // Assign HOD
  const handleAssignHod = async (e) => {
    e.preventDefault();
    if (!selectedDeptId || !selectedHodEmpId) {
      toast.error('Please select both department and employee');
      return;
    }
    try {
      setAssigningHod(true);
      await api.patch(`/departments/${selectedDeptId}/hod`, { employeeId: selectedHodEmpId });
      toast.success('HOD assigned successfully');
      setSelectedDeptId('');
      setSelectedHodEmpId('');
      fetchDepartments();
      fetchEmployees();
      fetchUsers(); // Refresh roles list
    } catch (error) {
      console.error('Error assigning HOD:', error);
      toast.error(error.message || 'Failed to assign HOD');
    } finally {
      setAssigningHod(false);
    }
  };

  // Remove HOD
  const handleRemoveHod = async (deptId) => {
    if (window.confirm('Are you sure you want to remove the HOD from this department?')) {
      try {
        await api.delete(`/departments/${deptId}/hod`);
        toast.success('HOD removed successfully');
        fetchDepartments();
        fetchUsers(); // Refresh roles list
      } catch (error) {
        console.error('Error removing HOD:', error);
        toast.error(error.message || 'Failed to remove HOD');
      }
    }
  };

  // Role Management helpers
  const fetchEmployeeRoles = async (empId) => {
    if (!empId) {
      setEmpRoles([]);
      setSelectedRoleToAssign('Employee');
      setRoleTabAllowedPages([]);
      return;
    }
    try {
      setLoadingRoles(true);
      const result = await api.get(`/employees/${empId}/roles`);
      const roles = result.data.map(r => r.role) || [];
      const currentRole = roles[0] || 'Employee';
      setEmpRoles(roles);
      setSelectedRoleToAssign(currentRole);

      const rawPages = result.data[0]?.allowedPages;
      const pages = Array.isArray(rawPages) && rawPages.length > 0
        ? rawPages
        : getDefaultPagesForRole(currentRole);
      setRoleTabAllowedPages(pages);
    } catch (error) {
      console.error('Error fetching roles:', error);
      toast.error('Failed to fetch roles for employee');
    } finally {
      setLoadingRoles(false);
    }
  };

  const handleRoleTabTogglePage = (pagePath) => {
    setRoleTabAllowedPages(prev => {
      const current = prev || [];
      return current.includes(pagePath)
        ? current.filter(p => p !== pagePath)
        : [...current, pagePath];
    });
  };

  const handleRoleTabToggleModule = (modulePages) => {
    const paths = modulePages.map(p => p.path);
    setRoleTabAllowedPages(prev => {
      const current = prev || [];
      const allEnabled = paths.every(p => current.includes(p));
      return allEnabled
        ? current.filter(p => !paths.includes(p))
        : Array.from(new Set([...current, ...paths]));
    });
  };

  const handleRoleTabRoleSelectChange = (newRole) => {
    setSelectedRoleToAssign(newRole);
    setRoleTabAllowedPages(getDefaultPagesForRole(newRole));
  };

  const handleRoleChange = async (roleName) => {
    try {
      await api.post(`/employees/${selectedEmpId}/roles`, {
        role: roleName,
        allowedPages: roleTabAllowedPages,
        allowed_pages: roleTabAllowedPages,
      });
      toast.success(`Role & page access for '${roleName}' updated successfully`);
      fetchEmployeeRoles(selectedEmpId);
      fetchUsers();
    } catch (error) {
      console.error('Error changing role:', error);
      toast.error(error.message || 'Failed to update role');
    }
  };

  // Canteen Manager helpers
  const canteenManagers = users
    .filter((u) => u.role === 'CanteenManager')
    .map((u) => {
      const emp = employees.find((e) => String(e.employee_id) === String(u.employee_id));
      const pages = Array.isArray(u.allowedPages) && u.allowedPages.length > 0 ? u.allowedPages : CANTEEN_PAGES;
      return {
        ...u,
        code: emp?.employee_code || u.username,
        designation: emp?.designation_name,
        departmentName: emp?.department?.department_name,
        pages,
      };
    });

  const handleAddCanteenManager = async (e) => {
    e.preventDefault();
    if (!selectedCanteenEmpId) {
      toast.error('Please select an employee');
      return;
    }
    const existing = users.find((u) => String(u.employee_id) === String(selectedCanteenEmpId));
    if (existing?.role === 'CanteenManager') {
      toast.error('This employee is already a Canteen Manager');
      return;
    }
    if (existing && existing.role !== 'Employee') {
      toast.error(`This employee is currently ${existing.role}. Change their role from the Employee Roles tab first.`);
      return;
    }
    try {
      setSavingCanteen(true);
      // null allowedPages => CanteenManager role preset (Dashboard + Scanner)
      await api.post(`/employees/${selectedCanteenEmpId}/roles`, { role: 'CanteenManager', allowedPages: null });
      toast.success('Canteen Manager added successfully');
      setSelectedCanteenEmpId('');
      fetchUsers();
    } catch (error) {
      console.error('Error adding canteen manager:', error);
      toast.error(error.message || 'Failed to add Canteen Manager');
    } finally {
      setSavingCanteen(false);
    }
  };

  const handleSaveCanteenManager = async (e) => {
    e.preventDefault();
    const { id, username, password, pages, otherPages } = editingManager;
    if (!username?.trim()) {
      toast.error('Username is required');
      return;
    }
    const canteenPages = normalizeCanteenPages(pages);
    if (!canteenPages.some((p) => CANTEEN_TOGGLE_PATHS.includes(p))) {
      toast.error('Enable at least one canteen feature, or remove the manager instead');
      return;
    }
    // Pages given from the Employee Roles tab are kept; only the canteen switches change here
    const isPreset = otherPages.length === 0
      && canteenPages.length === CANTEEN_PAGES.length
      && CANTEEN_PAGES.every((p) => canteenPages.includes(p));
    try {
      setSavingCanteen(true);
      await api.put(`/users/${id}`, {
        username: username.trim(),
        ...(password ? { password } : {}),
        role: 'CanteenManager',
        allowedPages: isPreset ? null : [...otherPages, ...canteenPages],
      });
      toast.success('Canteen Manager updated successfully');
      setEditingManager(null);
      fetchUsers();
    } catch (error) {
      console.error('Error updating canteen manager:', error);
      toast.error(error.message || 'Failed to update Canteen Manager');
    } finally {
      setSavingCanteen(false);
    }
  };

  const handleAddExternalUser = async (e) => {
    e.preventDefault();
    const { name, password, pages } = newExternal;
    if (!name.trim() || !password) {
      toast.error('Name and password are required');
      return;
    }
    if (!pages.some((p) => CANTEEN_TOGGLE_PATHS.includes(p))) {
      toast.error('Enable at least one canteen feature');
      return;
    }
    try {
      setSavingCanteen(true);
      const result = await api.post('/external-users', { ...newExternal, allowedPages: normalizeCanteenPages(pages) });
      const loginId = result?.data?.username;
      toast.success(`External Canteen Manager added. Login ID: ${loginId}`, { duration: 8000 });
      setNewExternal(EMPTY_EXTERNAL);
      fetchExternalUsers();
    } catch (error) {
      console.error('Error adding external user:', error);
      toast.error(error.message || 'Failed to add external user');
    } finally {
      setSavingCanteen(false);
    }
  };

  const handleSaveExternalUser = async (e) => {
    e.preventDefault();
    const { id, name, mobile, companyName, password, pages, isActive, role } = editingExternal;
    // External Administrator: full access, no canteen page switches
    const isExtAdmin = role === 'Admin';
    if (!name.trim()) {
      toast.error('Name is required');
      return;
    }
    if (!isExtAdmin && !pages.some((p) => CANTEEN_TOGGLE_PATHS.includes(p))) {
      toast.error('Enable at least one canteen feature, or delete the user instead');
      return;
    }
    try {
      setSavingCanteen(true);
      await api.put(`/external-users/${id}`, {
        name, mobile, companyName, isActive,
        ...(password ? { password } : {}),
        ...(isExtAdmin ? {} : { allowedPages: normalizeCanteenPages(pages) }),
      });
      toast.success('External user updated successfully');
      setEditingExternal(null);
      fetchExternalUsers();
    } catch (error) {
      console.error('Error updating external user:', error);
      toast.error(error.message || 'Failed to update external user');
    } finally {
      setSavingCanteen(false);
    }
  };

  const handleToggleExternalActive = async (ext) => {
    try {
      await api.put(`/external-users/${ext.id}`, { isActive: !ext.isActive });
      toast.success(ext.isActive ? `${ext.name} deactivated` : `${ext.name} activated`);
      fetchExternalUsers();
    } catch (error) {
      console.error('Error changing external user status:', error);
      toast.error(error.message || 'Failed to change status');
    }
  };

  const handleDeleteExternalUser = async (ext) => {
    if (!window.confirm(`Delete external user ${ext.name}? They will no longer be able to log in.`)) {
      return;
    }
    try {
      await api.delete(`/external-users/${ext.id}`);
      toast.success('External user deleted');
      fetchExternalUsers();
    } catch (error) {
      console.error('Error deleting external user:', error);
      toast.error(error.message || 'Failed to delete external user');
    }
  };

  const handleDownloadAllQrs = async () => {
    try {
      setDownloadingQrs(true);
      const result = await api.get('/canteen/qr/all');
      const all = result?.data || [];
      const list = qrDeptFilter ? all.filter((e) => e.department === qrDeptFilter) : all;
      if (list.length === 0) {
        toast.error('No employees found for this selection');
        return;
      }
      const suffix = qrDeptFilter ? qrDeptFilter.replace(/[^a-z0-9]+/gi, '_') : 'All';
      await generateCanteenQrPdf(list, `Canteen_QR_Codes_${suffix}.pdf`);
      toast.success(`Downloaded ${list.length} employee QR codes`);
    } catch (error) {
      console.error('Error downloading QR codes:', error);
      toast.error(error.message || 'Failed to download QR codes');
    } finally {
      setDownloadingQrs(false);
    }
  };

  const handleRemoveCanteenManager = async (manager) => {
    if (!window.confirm(`Remove ${manager.name} as Canteen Manager? They will go back to the normal Employee role.`)) {
      return;
    }
    try {
      await api.post(`/employees/${manager.id}/roles`, { role: 'Employee', allowedPages: null });
      toast.success('Canteen Manager removed successfully');
      fetchUsers();
    } catch (error) {
      console.error('Error removing canteen manager:', error);
      toast.error(error.message || 'Failed to remove Canteen Manager');
    }
  };

  const filteredUsers = users.filter(user =>
    (user.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (user.username || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Calculate pagination
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / ITEMS_PER_PAGE));
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto p-2 sm:p-4">

      {/* ── Top Header & Tab Navigation ──────────────────────────────── */}
      <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2.5 tracking-tight">
            <Sliders size={24} className="text-indigo-600" /> System Settings & Roles
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 font-medium mt-1">
            Manage employee login credentials, department HOD setups, and system access permissions.
          </p>
        </div>

        {/* Tab Switcher Buttons - Positioned Below Title & Description */}
        <div className="flex flex-wrap items-center gap-1.5 bg-gray-100/90 p-1.5 rounded-xl border border-gray-200/60 w-fit">
          <button
            onClick={() => setActiveTab('credentials')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'credentials'
                ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
            }`}
          >
            <Shield size={16} className={activeTab === 'credentials' ? 'text-indigo-600' : 'text-gray-400'} />
            User Credentials
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'credentials' ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-200 text-gray-600'
            }`}>
              {users.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('hod')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'hod'
                ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
            }`}
          >
            <Building size={16} className={activeTab === 'hod' ? 'text-indigo-600' : 'text-gray-400'} />
            HOD Setup
          </button>

          <button
            onClick={() => setActiveTab('approvers')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'approvers'
                ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
            }`}
          >
            <GitBranch size={16} className={activeTab === 'approvers' ? 'text-indigo-600' : 'text-gray-400'} />
            Leave/OT Approvers
          </button>

          <button
            onClick={() => setActiveTab('roles')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'roles'
                ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
            }`}
          >
            <Award size={16} className={activeTab === 'roles' ? 'text-indigo-600' : 'text-gray-400'} />
            Employee Roles
          </button>

          <button
            onClick={() => setActiveTab('canteen')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
              activeTab === 'canteen'
                ? 'bg-white text-indigo-700 shadow-sm border border-gray-200'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
            }`}
          >
            <Utensils size={16} className={activeTab === 'canteen' ? 'text-indigo-600' : 'text-gray-400'} />
            Canteen Management
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
              activeTab === 'canteen' ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-200 text-gray-600'
            }`}>
              {canteenManagers.length}
            </span>
          </button>
        </div>
      </div>

      {/* ── TAB 1: User Login Credentials Panel ───────────────────────── */}
      {activeTab === 'credentials' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="p-5 border-b border-gray-200 bg-gray-50/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Shield size={18} className="text-indigo-600" />
                Employee Login Credentials
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">View and manage employee access accounts (20 users per page).</p>
            </div>
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center self-start md:self-auto px-4 py-2 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-all shadow-sm font-bold text-xs sm:text-sm"
            >
              <UserPlus size={16} className="mr-2" />
              Create Credentials
            </button>
          </div>

          <div className="p-4 border-b border-gray-200 bg-white flex items-center justify-between gap-4">
            <div className="relative w-full max-w-md">
              <input
                type="text"
                placeholder="Search by employee name or username..."
                className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-gray-50 text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <Search size={16} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            </div>

            <span className="text-xs font-semibold text-gray-500 hidden sm:inline">
              Showing <span className="text-gray-900 font-bold">{filteredUsers.length}</span> total user accounts
            </span>
          </div>

          {/* Table Container */}
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-xs font-bold text-gray-500 uppercase tracking-wider">
                <tr>
                  <th className="px-6 py-3.5 text-left">Name</th>
                  <th className="px-6 py-3.5 text-left">Emp ID</th>
                  <th className="px-6 py-3.5 text-left">Username</th>
                  <th className="px-6 py-3.5 text-left">System Role</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {loadingUsers ? (
                  <tr>
                    <td colSpan="5" className="px-6 py-12 text-center text-gray-400 font-semibold">
                      <div className="flex flex-col items-center gap-2">
                        <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                        <span>Loading user credentials...</span>
                      </div>
                    </td>
                  </tr>
                ) : paginatedUsers.length > 0 ? (
                  paginatedUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <div className="flex items-center">
                          <div className="h-8 w-8 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center mr-3 text-xs border border-indigo-200">
                            {(user.name || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div className="text-sm font-semibold text-gray-900">{user.name}</div>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap font-mono text-xs font-bold text-indigo-700">
                        {user.employee_id ? `EMP-${String(user.employee_id).padStart(3, '0')}` : '-'}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-sm text-gray-600 font-mono">
                        {user.username}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          {user.role === 'Admin' ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
                              <Shield size={12} className="mr-1 text-purple-600" /> Administrator
                            </span>
                          ) : user.role === 'HR' ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200">
                              <Shield size={12} className="mr-1 text-teal-600" /> HR Specialist
                            </span>
                          ) : user.role === 'HOD' ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <Shield size={12} className="mr-1 text-amber-600" /> Department HOD
                            </span>
                          ) : user.role === 'CanteenManager' ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200">
                              <Shield size={12} className="mr-1 text-orange-600" /> Canteen Manager
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              <User size={12} className="mr-1 text-blue-600" /> Employee
                            </span>
                          )}

                          <span className="text-[11px] font-semibold text-gray-500">
                            {user.role === 'Admin'
                              ? 'All Pages (Full Access)'
                              : Array.isArray(user.allowed_pages) && user.allowed_pages.length > 0
                              ? `${user.allowed_pages.length} Pages Configured`
                              : `${getDefaultPagesForRole(user.role).length} Pages (Role Default)`}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex justify-end items-center space-x-1.5">
                          <button
                            onClick={() => handleOpenEditModal(user)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors"
                            title="Configure Page Access & Credentials"
                          >
                            <Sliders size={13} className="text-indigo-600" />
                            <span>Access & Edit</span>
                          </button>
                          <button
                            onClick={() => handleDeleteUser(user.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition-colors"
                            title="Disable Login"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" className="px-6 py-12 text-center text-gray-500 font-semibold">
                      No user accounts found matching your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* ── Pagination Footer (20 items per page) ────────────────── */}
          {!loadingUsers && filteredUsers.length > 0 && (
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm">
              <p className="text-gray-500">
                Showing{' '}
                <span className="font-bold text-gray-900">
                  {startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, filteredUsers.length)}
                </span>{' '}
                of <span className="font-bold text-gray-900">{filteredUsers.length}</span> accounts
              </p>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold flex items-center gap-1 text-xs transition-colors"
                >
                  <ChevronLeft size={14} /> Previous
                </button>

                <div className="flex items-center gap-1 px-2">
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const pageNum = idx + 1;
                    // Show first, last, current, and surrounding pages
                    if (
                      pageNum === 1 ||
                      pageNum === totalPages ||
                      Math.abs(pageNum - currentPage) <= 1
                    ) {
                      return (
                        <button
                          key={pageNum}
                          onClick={() => setCurrentPage(pageNum)}
                          className={`w-7 h-7 rounded-lg text-xs font-bold transition-all ${
                            currentPage === pageNum
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                          }`}
                        >
                          {pageNum}
                        </button>
                      );
                    }
                    if (pageNum === 2 && currentPage > 3) {
                      return <span key="dots1" className="text-gray-400 text-xs px-0.5">...</span>;
                    }
                    if (pageNum === totalPages - 1 && currentPage < totalPages - 2) {
                      return <span key="dots2" className="text-gray-400 text-xs px-0.5">...</span>;
                    }
                    return null;
                  })}
                </div>

                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold flex items-center gap-1 text-xs transition-colors"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: Department HOD Assignment Setup Panel ─────────────── */}
      {/* Leave/OT Approvers: admin raises -> HOD approves -> HR (per employee) */}
      {activeTab === 'approvers' && <ApproverMappingPanel />}

      {activeTab === 'hod' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 max-w-4xl mx-auto">
          <div className="p-6 border-b border-gray-200 bg-gray-50/50 rounded-t-2xl">
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Building size={20} className="text-indigo-600" />
              Department HOD Setup
            </h2>
            <p className="text-sm text-gray-500 mt-1">Assign Head of Department (HOD) leaders directly to company departments.</p>
          </div>

          <div className="p-6 space-y-6">
            <form onSubmit={handleAssignHod} className="space-y-4 bg-indigo-50/40 p-5 rounded-2xl border border-indigo-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Select Department</label>
                  <select
                    value={selectedDeptId}
                    onChange={(e) => setSelectedDeptId(e.target.value)}
                    className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-medium"
                    required
                  >
                    <option value="">-- Select Department --</option>
                    {departments.map(dept => (
                      <option key={dept.id} value={dept.id}>{dept.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Select HOD Employee</label>
                  <SearchableEmployeeSelect
                    employees={employees}
                    selectedEmployeeId={selectedHodEmpId}
                    onSelect={(emp) => {
                      setSelectedHodEmpId(emp ? emp.employee_id.toString() : '');
                    }}
                    placeholder="Type name or code to search HOD..."
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={assigningHod}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-sm transition-all disabled:opacity-50"
              >
                {assigningHod ? 'Assigning HOD...' : 'Assign Department HOD'}
              </button>
            </form>

            <div className="space-y-3 pt-2">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Current Department Leaders</h3>
              <div className="divide-y divide-gray-100 max-h-[320px] overflow-y-auto pr-1 custom-scrollbar">
                {loadingDepts ? (
                  <p className="text-sm text-gray-500 text-center py-6">Loading departments list...</p>
                ) : departments.length > 0 ? (
                  departments.map(dept => (
                    <div key={dept.id} className="py-3 flex items-center justify-between text-sm hover:bg-gray-50 px-2 rounded-lg transition-colors">
                      <div>
                        <span className="font-bold text-gray-900">{dept.name} Department</span>
                        <p className="text-xs font-medium text-gray-500 mt-0.5">
                          {dept.hodName ? `Current HOD: ${dept.hodName}` : 'No HOD Assigned'}
                        </p>
                      </div>
                      {dept.hodId && (
                        <button
                          onClick={() => handleRemoveHod(dept.id)}
                          className="px-3 py-1 text-xs text-red-600 hover:text-red-800 hover:bg-red-50 border border-red-200 rounded-lg font-bold transition-colors"
                        >
                          Remove HOD
                        </button>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 text-center py-6">No departments found</p>
                )}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-gray-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                  <History size={16} className="text-indigo-600" /> HOD Change History
                </h3>
                <select
                  value={hodLogDeptFilter}
                  onChange={(e) => setHodLogDeptFilter(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              {(() => {
                const rows = hodLogDeptFilter ? hodLogs.filter((l) => String(l.departmentId) === String(hodLogDeptFilter)) : hodLogs;
                if (rows.length === 0) {
                  return <p className="text-sm text-gray-500 text-center py-6">No HOD changes recorded yet</p>;
                }
                const person = (name, code) => (name ? `${name}${code ? ` (${code})` : ''}` : '—');
                const badge = {
                  ASSIGN: 'bg-emerald-50 text-emerald-700',
                  CHANGE: 'bg-amber-50 text-amber-700',
                  REMOVE: 'bg-red-50 text-red-700',
                };
                return (
                  <div className="max-h-[360px] overflow-auto border border-gray-100 rounded-xl">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 text-gray-600 uppercase tracking-wide sticky top-0">
                        <tr>
                          <th className="text-left px-3 py-2">Date &amp; Time</th>
                          <th className="text-left px-3 py-2">Department</th>
                          <th className="text-left px-3 py-2">Action</th>
                          <th className="text-left px-3 py-2">Previous HOD</th>
                          <th className="text-left px-3 py-2">New HOD</th>
                          <th className="text-left px-3 py-2">Changed By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {rows.map((l) => (
                          <tr key={l.id} className="hover:bg-gray-50">
                            <td className="px-3 py-2 whitespace-nowrap text-gray-600">{fmtDateTime(l.createdAt)}</td>
                            <td className="px-3 py-2 font-semibold text-gray-900">{l.departmentName}</td>
                            <td className="px-3 py-2">
                              <span className={`px-2 py-0.5 rounded-full font-bold ${badge[l.action] || 'bg-gray-100 text-gray-600'}`}>{l.action}</span>
                            </td>
                            <td className="px-3 py-2 text-gray-700">{person(l.previousHodName, l.previousHodCode)}</td>
                            <td className="px-3 py-2 text-gray-700">{person(l.newHodName, l.newHodCode)}</td>
                            <td className="px-3 py-2 text-gray-700">{l.performedByName || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: Canteen Manager Panel ──────────────────────────────── */}
      {activeTab === 'canteen' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 max-w-4xl mx-auto">
          <div className="p-6 border-b border-gray-200 bg-gray-50/50 rounded-t-2xl">
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Utensils size={20} className="text-indigo-600" />
              Canteen Management
            </h2>
            <p className="text-sm text-gray-500 mt-1">Add company employees or external people (e.g. canteen vendor staff) as Canteen Managers, and choose which canteen features and reports each one can use.</p>
          </div>

          <div className="p-6 space-y-6">
            <div className="flex items-center gap-1.5 bg-gray-100/90 p-1.5 rounded-xl border border-gray-200/60 w-fit">
              {[
                { id: 'employee', label: 'Company Employee' },
                { id: 'external', label: 'External Person' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCanteenMode(opt.id)}
                  className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                    canteenMode === opt.id ? 'bg-white text-indigo-700 shadow-sm border border-gray-200' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {canteenMode === 'employee' ? (
              <form onSubmit={handleAddCanteenManager} className="space-y-4 bg-indigo-50/40 p-5 rounded-2xl border border-indigo-100">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Select Employee</label>
                  <SearchableEmployeeSelect
                    employees={employees}
                    selectedEmployeeId={selectedCanteenEmpId}
                    onSelect={(emp) => setSelectedCanteenEmpId(emp ? emp.employee_id.toString() : '')}
                    placeholder="Type name or code to search employee..."
                  />
                  <p className="text-[11px] text-gray-500 mt-1.5">Starts with Dashboard + QR Scanner. Use Edit to switch on more features.</p>
                </div>
                <button
                  type="submit"
                  disabled={savingCanteen}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <UserPlus size={16} />
                  {savingCanteen && !editingManager ? 'Adding...' : 'Add Canteen Manager'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddExternalUser} className="space-y-4 bg-amber-50/40 p-5 rounded-2xl border border-amber-100">
                <p className="text-xs text-gray-600">For someone who is not a company employee (e.g. canteen vendor staff). They get a login only for the features switched on below, and never appear in employee, payroll or attendance lists.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Full Name *</label>
                    <input type="text" value={newExternal.name} onChange={(e) => setNewExternal({ ...newExternal, name: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" required />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Mobile</label>
                    <input type="tel" value={newExternal.mobile} onChange={(e) => setNewExternal({ ...newExternal, mobile: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Company / Vendor Name</label>
                    <input type="text" value={newExternal.companyName} onChange={(e) => setNewExternal({ ...newExternal, companyName: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Login ID</label>
                    <div className="w-full border border-dashed border-gray-300 rounded-xl px-3.5 py-2.5 text-sm text-gray-500 bg-gray-50">Auto-generated (EXT001, EXT002…)</div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Password *</label>
                    <input type="text" autoComplete="new-password" value={newExternal.password} onChange={(e) => setNewExternal({ ...newExternal, password: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" required />
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-amber-100 p-4">
                  <CanteenAccessToggles pages={newExternal.pages} onChange={(pages) => setNewExternal({ ...newExternal, pages })} />
                </div>
                <button
                  type="submit"
                  disabled={savingCanteen}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <UserPlus size={16} />
                  {savingCanteen && !editingExternal ? 'Adding...' : 'Add External Canteen Manager'}
                </button>
              </form>
            )}

            <div className="space-y-3 pt-2">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Current Canteen Managers</h3>
              {loadingUsers || loadingExternal ? (
                <p className="text-sm text-gray-500 text-center py-6">Loading canteen managers...</p>
              ) : canteenManagers.length + externalUsers.length > 0 ? (
                <div className="divide-y divide-gray-100">
                  {canteenManagers.map((m) => (
                    <div key={`emp-${m.id}`} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm hover:bg-gray-50 px-2 rounded-lg transition-colors">
                      <div className="min-w-0">
                        <span className="font-bold text-gray-900">{m.name}</span>
                        <span className="ml-2 text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{m.code}</span>
                        <span className="ml-1.5 text-[10px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full">Employee</span>
                        <p className="text-xs font-medium text-gray-500 mt-0.5">
                          {[m.designation, m.departmentName].filter(Boolean).join(' · ') || '—'} · Login: {m.username || '—'}
                        </p>
                        <FeatureBadges pages={m.pages} />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setEditingManager({
                            id: m.id,
                            name: m.name,
                            username: m.username || '',
                            password: '',
                            pages: m.pages.filter(isCanteenPage),
                            otherPages: (Array.isArray(m.allowedPages) ? m.allowedPages : []).filter((p) => !isCanteenPage(p)),
                          })}
                          className="px-3 py-1 text-xs text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 border border-indigo-200 rounded-lg font-bold transition-colors flex items-center gap-1"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          onClick={() => handleRemoveCanteenManager(m)}
                          className="px-3 py-1 text-xs text-red-600 hover:text-red-800 hover:bg-red-50 border border-red-200 rounded-lg font-bold transition-colors flex items-center gap-1"
                        >
                          <Trash2 size={12} /> Remove
                        </button>
                      </div>
                    </div>
                  ))}
                  {externalUsers.map((x) => (
                    <div key={`ext-${x.id}`} className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm hover:bg-gray-50 px-2 rounded-lg transition-colors ${x.isActive ? '' : 'opacity-60'}`}>
                      <div className="min-w-0">
                        <span className="font-bold text-gray-900">{x.name}</span>
                        <span className="ml-2 text-xs font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">{x.username}</span>
                        <span className="ml-1.5 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">External</span>
                        {x.role === 'Admin' && <span className="ml-1.5 text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">Administrator · full access</span>}
                        {!x.isActive && <span className="ml-1.5 text-[10px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded-full">Inactive</span>}
                        <p className="text-xs font-medium text-gray-500 mt-0.5">
                          {[x.companyName, x.mobile].filter(Boolean).join(' · ') || '—'} · Login ID: {x.username}
                        </p>
                        {x.role !== 'Admin' && <FeatureBadges pages={x.allowedPages || []} />}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setEditingExternal({
                            id: x.id,
                            name: x.name || '',
                            mobile: x.mobile || '',
                            companyName: x.companyName || '',
                            username: x.username || '',
                            password: '',
                            isActive: x.isActive,
                            pages: x.allowedPages || [],
                            role: x.role,
                          })}
                          className="px-3 py-1 text-xs text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 border border-indigo-200 rounded-lg font-bold transition-colors flex items-center gap-1"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          onClick={() => handleToggleExternalActive(x)}
                          className="px-3 py-1 text-xs text-gray-700 hover:bg-gray-100 border border-gray-300 rounded-lg font-bold transition-colors flex items-center gap-1"
                        >
                          {x.isActive ? <><Lock size={12} /> Deactivate</> : <><Unlock size={12} /> Activate</>}
                        </button>
                        <button
                          onClick={() => handleDeleteExternalUser(x)}
                          className="px-3 py-1 text-xs text-red-600 hover:text-red-800 hover:bg-red-50 border border-red-200 rounded-lg font-bold transition-colors flex items-center gap-1"
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 text-center py-6">No Canteen Managers assigned</p>
              )}
            </div>
          </div>

          <div className="px-6 pb-6">
            <div className="bg-emerald-50/40 border border-emerald-100 rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                  <QrCode size={16} className="text-emerald-600" />
                  Employee Canteen QR Codes
                </h3>
                <p className="text-xs text-gray-500 mt-1">
                  Download a printable PDF of every active employee's canteen QR with their name and ID, for employees who don't have a mobile phone.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <select
                  value={qrDeptFilter}
                  onChange={(e) => setQrDeptFilter(e.target.value)}
                  className="flex-1 border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white font-medium"
                >
                  <option value="">All Departments</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.name}>{dept.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleDownloadAllQrs}
                  disabled={downloadingQrs}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Download size={16} />
                  {downloadingQrs ? 'Generating PDF...' : 'Download QR Codes (PDF)'}
                </button>
              </div>
            </div>
          </div>

          {editingManager && (
            <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
              <form onSubmit={handleSaveCanteenManager} className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
                <div className="p-5 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="text-base font-bold text-gray-900">Edit Canteen Manager: <span className="text-indigo-700">{editingManager.name}</span></h3>
                  <button type="button" onClick={() => setEditingManager(null)} className="text-gray-400 hover:text-gray-600">
                    <X size={18} />
                  </button>
                </div>
                <div className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Login Username</label>
                    <input
                      type="text"
                      value={editingManager.username}
                      onChange={(e) => setEditingManager({ ...editingManager, username: e.target.value })}
                      className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">New Password</label>
                    <input
                      type="text"
                      value={editingManager.password}
                      onChange={(e) => setEditingManager({ ...editingManager, password: e.target.value })}
                      placeholder="Leave blank to keep current password"
                      className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <CanteenAccessToggles pages={editingManager.pages} onChange={(pages) => setEditingManager({ ...editingManager, pages })} />
                </div>
                <div className="p-5 border-t border-gray-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingManager(null)}
                    className="px-4 py-2 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 font-semibold rounded-xl text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCanteen}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                  >
                    {savingCanteen ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {editingExternal && (
            <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
              <form onSubmit={handleSaveExternalUser} className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
                <div className="p-5 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="text-base font-bold text-gray-900">Edit External User: <span className="text-indigo-700">{editingExternal.name}</span></h3>
                  <button type="button" onClick={() => setEditingExternal(null)} className="text-gray-400 hover:text-gray-600">
                    <X size={18} />
                  </button>
                </div>
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Full Name</label>
                      <input type="text" value={editingExternal.name} onChange={(e) => setEditingExternal({ ...editingExternal, name: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" required />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Mobile</label>
                      <input type="tel" value={editingExternal.mobile} onChange={(e) => setEditingExternal({ ...editingExternal, mobile: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Company / Vendor Name</label>
                      <input type="text" value={editingExternal.companyName} onChange={(e) => setEditingExternal({ ...editingExternal, companyName: e.target.value })} className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Login ID</label>
                      <div className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-gray-700 bg-gray-50">{editingExternal.username}</div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">New Password</label>
                      <input type="text" autoComplete="new-password" value={editingExternal.password} onChange={(e) => setEditingExternal({ ...editingExternal, password: e.target.value })} placeholder="Leave blank to keep current" className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-sm font-medium text-gray-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingExternal.isActive}
                      onChange={(e) => setEditingExternal({ ...editingExternal, isActive: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Active (can log in)
                  </label>
                  {editingExternal.role === 'Admin' ? (
                    <div className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
                      <div className="font-bold">Administrator · full access</div>
                      <div className="text-xs mt-0.5">This login can open every page, like any Admin. Canteen feature switches don't apply. Use Deactivate or Delete to remove access.</div>
                    </div>
                  ) : (
                    <CanteenAccessToggles pages={editingExternal.pages} onChange={(pages) => setEditingExternal({ ...editingExternal, pages })} />
                  )}
                </div>
                <div className="p-5 border-t border-gray-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingExternal(null)}
                    className="px-4 py-2 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 font-semibold rounded-xl text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCanteen}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm disabled:opacity-50"
                  >
                    {savingCanteen ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: Employee Role Management Panel ─────────────────────── */}
      {activeTab === 'roles' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 max-w-4xl mx-auto">
          <div className="p-6 border-b border-gray-200 bg-gray-50/50 rounded-t-2xl">
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Award size={20} className="text-indigo-600" />
              Employee Role Management
            </h2>
            <p className="text-sm text-gray-500 mt-1">Customize and assign system authorization roles for individual employees.</p>
          </div>

          <div className="p-6 space-y-6">
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">
                Select Employee to Manage Role
              </label>
              <SearchableEmployeeSelect
                employees={employees}
                selectedEmployeeId={selectedEmpId}
                onSelect={(emp) => {
                  const empId = emp ? emp.employee_id.toString() : '';
                  setSelectedEmpId(empId);
                  fetchEmployeeRoles(empId);
                }}
                placeholder="Type name or code to search employee..."
              />
            </div>

            {selectedEmpId ? (
              <div className="bg-indigo-50/40 border border-indigo-100 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-indigo-100">
                  <div>
                    <h3 className="text-base font-bold text-gray-900">
                      Manage Role & Access: <span className="text-indigo-700 font-extrabold">{employees.find(e => e.employee_id.toString() === selectedEmpId)?.name_as_per_aadhar}</span>
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">Change employee role and toggle specific page access on or off.</p>
                  </div>
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                    EMP-{selectedEmpId}
                  </span>
                </div>

                {loadingRoles ? (
                  <p className="text-sm text-gray-500 text-center py-6">Loading assigned role details...</p>
                ) : (
                  <div className="space-y-6">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">
                        Active System Role
                      </label>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        <select
                          value={selectedRoleToAssign}
                          onChange={(e) => handleRoleTabRoleSelectChange(e.target.value)}
                          className="flex-1 border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-semibold"
                        >
                          <option value="Employee">Employee (Self-Service)</option>
                          <option value="HOD">HOD (Department Leader)</option>
                          <option value="Admin">Admin (Full System Control)</option>
                          <option value="HR">HR Specialist</option>
                          <option value="CanteenManager">Canteen Manager</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => handleRoleChange(selectedRoleToAssign)}
                          className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <CheckCircle size={16} />
                          Save Role & Access
                        </button>
                      </div>
                    </div>

                    {/* Page Access Toggles inside Tab 3 */}
                    <div className="bg-white rounded-xl border border-indigo-100 p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                        <div>
                          <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                            <Sliders size={16} className="text-indigo-600" />
                            Dynamic Page Permissions
                          </h4>
                          <p className="text-xs text-gray-500 mt-0.5">Toggle individual page access ON or OFF for this employee.</p>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {(roleTabAllowedPages || []).length} / {getAllPagePaths().length} Pages ON
                          </span>
                          <button
                            type="button"
                            onClick={() => setRoleTabAllowedPages(getAllPagePaths())}
                            className="px-2.5 py-1 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                          >
                            All ON
                          </button>
                          <button
                            type="button"
                            onClick={() => setRoleTabAllowedPages([])}
                            className="px-2.5 py-1 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                          >
                            All OFF
                          </button>
                          <button
                            type="button"
                            onClick={() => setRoleTabAllowedPages(getDefaultPagesForRole(selectedRoleToAssign))}
                            className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                          >
                            Reset Preset
                          </button>
                        </div>
                      </div>

                      <div className="space-y-4 max-h-[480px] overflow-y-auto pr-1">
                        {SYSTEM_MODULES.map((module) => {
                          const modulePaths = module.pages.map((p) => p.path);
                          const activeInModule = modulePaths.filter((p) => (roleTabAllowedPages || []).includes(p)).length;
                          const allModuleActive = activeInModule === modulePaths.length;

                          return (
                            <div key={module.id} className="bg-gray-50/70 border border-gray-200 rounded-xl p-3.5 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs font-bold text-gray-900 uppercase tracking-wide">
                                    {module.label}
                                  </span>
                                  <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600">
                                    {activeInModule}/{module.pages.length} ON
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRoleTabToggleModule(module.pages)}
                                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                                >
                                  {allModuleActive ? 'Turn Off All' : 'Turn On All'}
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {module.pages.map((page) => {
                                  const isAllowed = (roleTabAllowedPages || []).includes(page.path);
                                  return (
                                    <div
                                      key={page.id}
                                      onClick={() => handleRoleTabTogglePage(page.path)}
                                      className={`flex items-center justify-between p-2.5 rounded-lg border transition-all cursor-pointer select-none ${
                                        isAllowed
                                          ? 'bg-emerald-50/50 border-emerald-200 hover:bg-emerald-50'
                                          : 'bg-white border-gray-200 hover:bg-gray-50'
                                      }`}
                                    >
                                      <div className="min-w-0 flex-1 pr-2">
                                        <p className="text-xs font-bold text-gray-900 truncate">{page.label}</p>
                                        <p className="text-[10px] font-mono text-gray-400">{page.path}</p>
                                      </div>

                                      {/* Toggle Switch */}
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <span className={`text-[10px] font-extrabold ${isAllowed ? 'text-emerald-700' : 'text-gray-400'}`}>
                                          {isAllowed ? 'ON' : 'OFF'}
                                        </span>
                                        <div
                                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                            isAllowed ? 'bg-emerald-600' : 'bg-gray-300'
                                          }`}
                                        >
                                          <span
                                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                                              isAllowed ? 'translate-x-4' : 'translate-x-0'
                                            }`}
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="h-[220px] flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-2xl text-gray-400 text-sm gap-2">
                <Award size={32} className="opacity-30" />
                <span className="font-medium">Select an employee from the dropdown above to view or update their system role and page access.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* User Add/Edit Modal with Granular Page Access Toggles */}
      {showModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={handleCloseModal}></div>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col relative z-10 animate-in fade-in zoom-in duration-200 overflow-hidden">
            {/* Modal Sticky Header */}
            <div className="p-5 border-b border-gray-100 bg-indigo-600 text-white flex items-center justify-between rounded-t-2xl shrink-0">
              <div>
                <h3 className="font-bold text-base sm:text-lg flex items-center gap-2">
                  {isEditing ? <Sliders size={20} /> : <UserPlus size={20} />}
                  {isEditing ? 'Edit User Credentials & Page Access' : 'Create User Credentials & Page Access'}
                </h3>
                <p className="text-xs text-indigo-100 mt-0.5">
                  Set user login credentials and configure toggle-based page permissions.
                </p>
              </div>
              <button onClick={handleCloseModal} className="text-white/80 hover:text-white transition-colors p-1 rounded-lg hover:bg-indigo-700">
                <X size={20} />
              </button>
            </div>

            {/* Modal Scrollable Form Body */}
            <form onSubmit={handleSubmitUser} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              {/* Top Details Section */}
              <div className="bg-gray-50 border border-gray-200/80 rounded-xl p-4 sm:p-5 space-y-4">
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                  <User size={14} className="text-indigo-600" /> Account Credentials
                </h4>

                {!isEditing && (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
                      Select Employee <span className="text-red-500">*</span>
                    </label>
                    <SearchableEmployeeSelect
                      employees={employees}
                      selectedEmployeeId={currentUser.employee_id}
                      onSelect={(emp) => {
                        setCurrentUser(prev => ({
                          ...prev,
                          employee_id: emp ? emp.employee_id.toString() : '',
                          name: emp ? emp.name_as_per_aadhar : prev.name
                        }));
                        if (emp) setEmployeeSelectError(false);
                      }}
                      placeholder="Type name or employee code to search..."
                      error={employeeSelectError}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Full Name</label>
                    <input
                      type="text"
                      name="name"
                      value={currentUser.name}
                      onChange={handleInputChange}
                      placeholder="Employee Full Name"
                      className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Username</label>
                    <input
                      type="text"
                      name="username"
                      value={currentUser.username}
                      onChange={handleInputChange}
                      placeholder="System Login Username"
                      className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-mono"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
                      {isEditing ? 'New Password (Leave blank to keep current)' : 'Password'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        name="password"
                        value={currentUser.password}
                        onChange={handleInputChange}
                        placeholder={isEditing ? '••••••••' : 'Enter login password'}
                        className="w-full border border-gray-300 rounded-xl pl-3.5 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-mono"
                        required={!isEditing}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">
                      System Access Role
                    </label>
                    <select
                      name="role"
                      value={currentUser.role}
                      onChange={(e) => handleModalRoleChange(e.target.value)}
                      className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-semibold"
                    >
                      <option value="Employee">Employee (Self-Service)</option>
                      <option value="HOD">HOD (Department Leader)</option>
                      <option value="Admin">Admin (Full Control)</option>
                      <option value="HR">HR Specialist</option>
                      <option value="CanteenManager">Canteen Manager</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Dynamic Page Access Toggles Section */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-indigo-50/60 border border-indigo-100 rounded-xl">
                  <div>
                    <h4 className="text-sm font-black text-gray-900 flex items-center gap-2">
                      <Sliders size={18} className="text-indigo-600" />
                      Accessible System Pages (Toggle Control)
                    </h4>
                    <p className="text-xs text-gray-600 mt-0.5">
                      Toggle pages ON to grant access and display in sidebar. Toggle OFF to deny access.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-sm">
                      {(currentUser.allowedPages || []).length} / {getAllPagePaths().length} Pages Active
                    </span>
                    <button
                      type="button"
                      onClick={handleSelectAllModalPages}
                      className="px-2.5 py-1 text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={handleDeselectAllModalPages}
                      className="px-2.5 py-1 text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                      Deselect All
                    </button>
                    <button
                      type="button"
                      onClick={handleResetModalPagesToDefault}
                      className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-100/80 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors"
                    >
                      Reset to {currentUser.role} Preset
                    </button>
                  </div>
                </div>

                {/* Modules & Pages Grid */}
                <div className="space-y-4">
                  {SYSTEM_MODULES.map((module) => {
                    const modulePaths = module.pages.map((p) => p.path);
                    const activeInModule = modulePaths.filter((p) => (currentUser.allowedPages || []).includes(p)).length;
                    const allModuleActive = activeInModule === modulePaths.length;

                    return (
                      <div key={module.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                          <div>
                            <span className="text-xs font-extrabold text-gray-900 uppercase tracking-wide">
                              {module.label}
                            </span>
                            <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                              {activeInModule} / {module.pages.length} Allowed
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleModalModule(module.pages)}
                            className="text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                          >
                            {allModuleActive ? 'Turn Off Module' : 'Turn On Module'}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {module.pages.map((page) => {
                            const isAllowed = (currentUser.allowedPages || []).includes(page.path);
                            return (
                              <div
                                key={page.id}
                                onClick={() => handleToggleModalPage(page.path)}
                                className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer select-none ${
                                  isAllowed
                                    ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50/70'
                                    : 'bg-gray-50/60 border-gray-200 hover:bg-gray-100/80'
                                }`}
                              >
                                <div className="min-w-0 flex-1 pr-3">
                                  <p className="text-xs font-bold text-gray-900 truncate">{page.label}</p>
                                  <p className="text-[10px] font-mono text-gray-400">{page.path}</p>
                                </div>

                                {/* Custom Accessible Toggle Switch */}
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className={`text-[10px] font-extrabold ${isAllowed ? 'text-emerald-700' : 'text-gray-400'}`}>
                                    {isAllowed ? 'ON' : 'OFF'}
                                  </span>
                                  <div
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                      isAllowed ? 'bg-emerald-600' : 'bg-gray-300'
                                    }`}
                                  >
                                    <span
                                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                                        isAllowed ? 'translate-x-5' : 'translate-x-0'
                                      }`}
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Modal Sticky Footer */}
              <div className="sticky bottom-0 bg-white pt-4 pb-2 border-t border-gray-100 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-5 py-2.5 border border-gray-300 rounded-xl text-gray-700 hover:bg-gray-50 text-sm font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center gap-1.5"
                >
                  <Check size={16} />
                  {isEditing ? 'Save Changes' : 'Create Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
