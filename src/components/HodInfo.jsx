import React, { useEffect, useState } from 'react';
import { UserCheck, AlertTriangle, Users, ShieldCheck, ArrowDown } from 'lucide-react';
import api from '../lib/api';

/** HOD of the logged-in employee: { departmentName, hodName, hodCode, isSelfHod } or null */
export const useMyHod = () => {
  const [hod, setHod] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    api.get('/employees/my-hod')
      .then((res) => { if (alive) setHod(res?.data || null); })
      .catch(() => { if (alive) setHod(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  return { hod, loading };
};

/**
 * Shows who approves a request at the HOD stage.
 * Pass the HOD fields of the employee the request is for (own HOD from useMyHod,
 * or the selected employee's HOD when HR raises it on their behalf).
 */
const HodInfo = ({ hodName, hodCode, departmentName, isSelfHod = false, loading = false, className = '' }) => {
  if (loading) {
    return <div className={`text-xs text-gray-400 ${className}`}>Loading HOD…</div>;
  }

  if (isSelfHod) {
    return (
      <div className={`flex items-start gap-2 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-800 ${className}`}>
        <UserCheck size={16} className="mt-0.5 shrink-0" />
        <span>You are the HOD{departmentName ? ` of ${departmentName}` : ''}.</span>
      </div>
    );
  }

  if (!hodName) {
    return (
      <div className={`flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 ${className}`}>
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <span>HOD is not assigned for {departmentName ? <b>{departmentName}</b> : 'this'} department yet.</span>
      </div>
    );
  }

  return (
    <div className={`flex items-start gap-2 rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ${className}`}>
      <UserCheck size={16} className="mt-0.5 shrink-0" />
      <span>
        Your HOD: <b>{hodName}</b>{hodCode ? ` (${hodCode})` : ''}{departmentName ? ` · ${departmentName}` : ''}
        <span className="block text-xs text-emerald-700">This request goes to them for approval first.</span>
      </span>
    </div>
  );
};


/**
 * Full approval chain of the employee a request is for: Admin (raises) -> HOD (approves) -> HR.
 * Also tells the form whether the logged-in user may raise it (onCanRaise), so Submit can be blocked
 * with a clear message instead of a server error.
 */
export const ApprovalChainInfo = ({ employeeId, onCanRaise, className = '' }) => {
  const [chain, setChain] = useState(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!employeeId) { setChain(null); onCanRaise?.(true); return; }
    let alive = true;
    setLoading(true);
    api.get(`/leaves/approval-chain/${employeeId}`)
      .then((r) => { if (alive) { setChain(r?.data || null); onCanRaise?.(r?.data ? r.data.canRaise : true); } })
      .catch(() => { if (alive) { setChain(null); onCanRaise?.(true); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId]);

  if (!employeeId) return null;
  if (loading) return <div className={`text-xs text-gray-400 ${className}`}>Loading approval chain…</div>;
  if (!chain) return null;

  const who = (p) => (p ? <><b>{p.name}</b>{p.code ? ` (${p.code})` : ''}</> : <span className="text-amber-700">not assigned</span>);
  const adminText = chain.mapped
    ? chain.admins.map((a, i) => <React.Fragment key={a.id}>{i > 0 && ', '}{who(a)}</React.Fragment>)
    : <span className="text-gray-500">Admin who heads {chain.department || 'the department'}</span>;

  return (
    <div className={`rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 space-y-1.5 ${className}`}>
      <div className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Approval route</div>
      <div className="flex items-start gap-2"><Users size={15} className="mt-0.5 shrink-0 text-indigo-600" /><span>Admin (raises request): {adminText}</span></div>
      <ArrowDown size={12} className="ml-1 text-gray-400" />
      <div className="flex items-start gap-2">
        <UserCheck size={15} className="mt-0.5 shrink-0 text-emerald-600" />
        <span>HOD (approves): {who(chain.hod)}{chain.hodIsSelf && <span className="text-xs text-gray-500"> — own HOD, goes straight to HR</span>}</span>
      </div>
      <ArrowDown size={12} className="ml-1 text-gray-400" />
      <div className="flex items-start gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-gray-600" /><span>HR (final approval)</span></div>
      {!chain.canRaise && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-red-700 text-xs mt-1">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            You can't raise this request.{' '}
            {chain.mapped ? <>Only {chain.admins.map((a) => a.name).join(' / ')} can raise it for this employee.</> : 'Only an Admin who heads this department can raise it.'}
          </span>
        </div>
      )}
    </div>
  );
};

/** One-line HOD label for request lists, e.g. under a "Pending HOD" status badge */
export const HodLabel = ({ hodName, hodCode }) => (
  hodName
    ? <span className="block text-[11px] text-gray-500 mt-0.5">HOD: {hodName}{hodCode ? ` (${hodCode})` : ''}</span>
    : <span className="block text-[11px] text-amber-600 mt-0.5">HOD not assigned</span>
);

export default HodInfo;
