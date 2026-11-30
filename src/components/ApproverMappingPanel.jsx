import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Search, Edit2, Trash2, X, GitBranch, Users, UserCheck, AlertCircle, ChevronDown, ChevronUp, ArrowRight, ShieldCheck } from 'lucide-react';
import api from '../lib/api';
import SearchableEmployeeSelect from './SearchableEmployeeSelect';

/**
 * Settings → Leave/OT Approvers, shown as teams.
 * A team = the admin(s) who raise leave/OT for a set of employees + the HOD who approves it before HR.
 * One app department can be split across several teams, so each card lists the departments it covers.
 * Employees without an entry use their department HOD (old rule).
 */
const label = (p) => (p ? `${p.name}${p.code ? ` (${p.code})` : ''}` : '');
const has = (v, q) => String(v || '').toLowerCase().includes(q);

const Person = ({ p, tone }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${
    tone === 'hod' ? 'bg-green-50 text-green-700 border-green-100' : 'bg-indigo-50 text-indigo-700 border-indigo-100'
  }`}>
    {tone === 'hod' ? <UserCheck size={11} /> : <Users size={11} />} {label(p)}
  </span>
);

const ApproverMappingPanel = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [allEmployees, setAllEmployees] = useState([]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(new Set());
  const [editing, setEditing] = useState(null); // { employeeIds, hodId, admins, title }
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get('/leaves/approvers');
      setRows(r.data || []);
    } catch (e) {
      toast.error(e.message || 'Failed to load approvers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    api.get('/employees/active?all=true').then((r) => setAllEmployees(r.data || [])).catch(() => {});
  }, []);

  // Group assigned employees into teams (same HOD + same admins)
  const teams = useMemo(() => {
    const m = new Map();
    rows.filter((r) => r.mapped).forEach((r) => {
      const adminIds = r.admins.map((a) => a.id).sort((a, b) => a - b);
      const key = `${r.hod_id}|${adminIds.join(',')}`;
      if (!m.has(key)) {
        m.set(key, { key, hod: { id: r.hod_id, name: r.hod_name, code: r.hod_code }, admins: r.admins, employees: [] });
      }
      m.get(key).employees.push(r);
    });
    return [...m.values()]
      .map((t) => {
        const depts = {};
        t.employees.forEach((e) => { const d = e.department || 'No department'; depts[d] = (depts[d] || 0) + 1; });
        return { ...t, depts: Object.entries(depts).sort((a, b) => b[1] - a[1]) };
      })
      .sort((a, b) => b.employees.length - a.employees.length);
  }, [rows]);
  const unassigned = useMemo(() => rows.filter((r) => !r.mapped), [rows]);

  // Search: matches the team's admins/HOD (whole team shown) or individual employees/departments (only those shown)
  const q = search.trim().toLowerCase();
  const visibleTeams = useMemo(() => {
    if (!q) return teams.map((t) => ({ ...t, shown: t.employees }));
    return teams
      .map((t) => {
        const teamHit = [t.hod.name, t.hod.code, ...t.admins.flatMap((a) => [a.name, a.code])].some((v) => has(v, q));
        const shown = teamHit ? t.employees : t.employees.filter((e) => [e.name, e.code, e.department].some((v) => has(v, q)));
        return { ...t, shown, teamHit };
      })
      .filter((t) => t.shown.length > 0);
  }, [teams, q]);
  const visibleUnassigned = q ? unassigned.filter((e) => [e.name, e.code, e.department].some((v) => has(v, q))) : unassigned;

  const isOpen = (key) => open.has(key) || (q && visibleTeams.find((t) => t.key === key && !t.teamHit));
  const toggleOpen = (key) => setOpen((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const openEdit = (employeeIds, preset, title) => setEditing({
    employeeIds,
    hodId: preset?.hod?.id ? String(preset.hod.id) : '',
    admins: preset?.admins || [],
    title,
  });

  const save = async () => {
    if (!editing.hodId) return toast.error('Select the HOD');
    if (editing.admins.length === 0) return toast.error('Add at least one admin');
    setSaving(true);
    try {
      const r = await api.put('/leaves/approvers', {
        employeeIds: editing.employeeIds,
        hodId: Number(editing.hodId),
        adminIds: editing.admins.map((a) => a.id),
      });
      toast.success(r.message || 'Saved');
      setEditing(null);
      load();
    } catch (e) {
      toast.error(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r) => {
    if (!window.confirm(`Remove ${r.name} from this team? Their leave/OT will then go to the department HOD (${r.dept_hod_name || 'none'}).`)) return;
    try {
      await api.delete(`/leaves/approvers/${r.id}`);
      toast.success('Removed');
      load();
    } catch (e) {
      toast.error(e.message || 'Remove failed');
    }
  };

  const EmployeeList = ({ list, team }) => (
    <div className="border-t border-gray-100 max-h-96 overflow-y-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-[11px] font-bold text-gray-500 uppercase tracking-wide sticky top-0">
          <tr>
            <th className="px-4 py-2 text-left">Employee</th>
            <th className="px-4 py-2 text-left">Department</th>
            <th className="px-4 py-2 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {list.map((e) => (
            <tr key={e.id} className="hover:bg-gray-50">
              <td className="px-4 py-2">
                <span className="font-semibold text-gray-900">{e.name}</span>
                <span className="ml-2 text-xs font-mono text-indigo-600">{e.code}</span>
              </td>
              <td className="px-4 py-2 text-gray-600">{e.department || '—'}</td>
              <td className="px-4 py-2 text-right whitespace-nowrap">
                <button
                  onClick={() => openEdit([e.id], team, `Change admin & HOD for ${e.name}`)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 rounded-lg"
                >
                  <Edit2 size={12} /> {team ? 'Change' : 'Assign'}
                </button>
                {team && (
                  <button onClick={() => remove(e)} title="Remove from team (use department HOD)"
                    className="ml-1 inline-flex items-center p-1 text-red-600 hover:bg-red-50 rounded-lg">
                    <Trash2 size={13} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200">
      <div className="p-6 border-b border-gray-200 bg-gray-50/50 rounded-t-2xl">
        <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <GitBranch size={20} className="text-indigo-600" />
          Leave / OT Approvers
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Each team: the <b>admin</b> raises leave/OT for the employees → the <b>HOD</b> approves → <b>HR</b> gives final approval.
          {' '}{teams.length} teams · {rows.length - unassigned.length} employees assigned · {unassigned.length} use the department HOD.
        </p>
        <div className="relative mt-4 max-w-xl">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search admin, HOD, employee, code or department..."
            className="w-full pl-9 pr-9 py-2.5 border border-gray-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700" aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="p-6 space-y-4">
        {loading && <div className="text-center text-gray-500 py-10">Loading…</div>}
        {!loading && visibleTeams.length === 0 && visibleUnassigned.length === 0 && (
          <div className="text-center text-gray-500 py-10">Nothing matches “{search}”.</div>
        )}

        {!loading && visibleTeams.map((t) => {
          const expanded = isOpen(t.key);
          const filteredCount = q && !t.teamHit;
          return (
            <div key={t.key} className="border border-gray-200 rounded-2xl overflow-hidden">
              <div className="p-4 flex flex-col lg:flex-row lg:items-center gap-4">
                {/* Chain: admins -> HOD -> HR */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-gray-400 uppercase">Admin</span>
                    {t.admins.map((a) => <Person key={a.id} p={a} />)}
                    <ArrowRight size={14} className="text-gray-400" />
                    <span className="text-[11px] font-bold text-gray-400 uppercase">HOD</span>
                    <Person p={t.hod} tone="hod" />
                    <ArrowRight size={14} className="text-gray-400" />
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600"><ShieldCheck size={12} /> HR</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {t.depts.map(([d, n]) => (
                      <span key={d} className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[11px] font-semibold">{d} · {n}</span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right mr-2">
                    <div className="text-2xl font-bold text-gray-900 leading-none">{filteredCount ? `${t.shown.length}/` : ''}{t.employees.length}</div>
                    <div className="text-[11px] text-gray-500 font-semibold uppercase">employees</div>
                  </div>
                  <button onClick={() => toggleOpen(t.key)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-gray-700 border border-gray-200 rounded-xl hover:bg-gray-50">
                    {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {expanded ? 'Hide' : 'Show'} employees
                  </button>
                  <button
                    onClick={() => openEdit(t.employees.map((e) => e.id), t, `Edit team (${t.employees.length} employees)`)}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700">
                    <Edit2 size={13} /> Edit team
                  </button>
                </div>
              </div>
              {expanded && <EmployeeList list={t.shown} team={t} />}
            </div>
          );
        })}

        {!loading && visibleUnassigned.length > 0 && (
          <div className="border border-amber-200 bg-amber-50/30 rounded-2xl overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-amber-800 flex items-center gap-1.5"><AlertCircle size={16} /> Not in any team</div>
                <div className="text-xs text-amber-700 mt-0.5">Their leave/OT goes to their department HOD. Use “Assign” to put them in a team.</div>
              </div>
              <div className="text-2xl font-bold text-amber-800">{visibleUnassigned.length}</div>
            </div>
            <EmployeeList list={visibleUnassigned} team={null} />
          </div>
        )}
      </div>

      {/* Edit modal: team-wide or one employee */}
      {editing && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">{editing.title}</h3>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-gray-700" aria-label="Close"><X size={20} /></button>
            </div>
            <div className="p-5 space-y-5">
              {editing.employeeIds.length > 1 && (
                <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-xl p-3">
                  This changes the admin and HOD for all {editing.employeeIds.length} employees in this team.
                  To move just one person, use “Change” next to their name.
                </p>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">Admin(s) — raise leave/OT</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {editing.admins.map((a) => (
                    <span key={a.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold">
                      {label(a)}
                      <button onClick={() => setEditing((ed) => ({ ...ed, admins: ed.admins.filter((x) => x.id !== a.id) }))}
                        className="hover:text-red-600" aria-label={`Remove ${a.name}`}><X size={12} /></button>
                    </span>
                  ))}
                  {editing.admins.length === 0 && <span className="text-xs text-gray-400">No admin added yet</span>}
                </div>
                <SearchableEmployeeSelect
                  key={editing.admins.length}
                  employees={allEmployees.filter((e) => !editing.admins.some((a) => a.id === e.employee_id))}
                  selectedEmployeeId=""
                  onSelect={(emp) => emp && setEditing((ed) => ({
                    ...ed,
                    admins: [...ed.admins, { id: emp.employee_id, name: emp.name_as_per_aadhar, code: emp.employee_code }],
                  }))}
                  placeholder="Search name or code to add an admin..."
                  searchBy="both"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">HOD — approves before HR</label>
                <SearchableEmployeeSelect
                  employees={allEmployees}
                  selectedEmployeeId={editing.hodId}
                  onSelect={(emp) => setEditing((ed) => ({ ...ed, hodId: emp ? String(emp.employee_id) : '' }))}
                  placeholder="Search name or code..."
                  searchBy="both"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-5 border-t border-gray-200 bg-gray-50/50 rounded-b-2xl">
              <button onClick={() => setEditing(null)} className="px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 rounded-xl">Cancel</button>
              <button onClick={save} disabled={saving}
                className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-60">
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApproverMappingPanel;
