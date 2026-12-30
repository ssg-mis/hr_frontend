import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../lib/api';
import { addMonths, buildSchedule } from './emiSchedule';

const label = (month) => {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
};
const rupees = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;

const EmiMonthPlan = ({ loan, onChanged, onBack }) => {
    const now = new Date();
    const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const earliest = addMonths(current, -1);
    const [month, setMonth] = useState(''); // one-month amount: the admin picks the month
    const [amount, setAmount] = useState('');
    const [changes, setChanges] = useState({}); // ticks not saved yet
    const [busy, setBusy] = useState(false);
    const [year, setYear] = useState(now.getFullYear());

    const total = Number(loan.loanAmount);
    const emi = Number(loan.emiAmount);
    const balance = Number(loan.recovery?.outstanding ?? total);
    const plan = (loan.overrides || []).filter((o) => o.period >= earliest);
    const saved = Object.fromEntries(plan.map((o) => [o.period, Number(o.amount)]));
    const skipped = plan.filter((o) => Number(o.amount) === 0).map((o) => o.period);
    const isTicked = (m) => changes[m] ?? skipped.includes(m);
    // past months are history: what payroll actually cut
    const cutBefore = (m) => (loan.recovery?.recoveries || []).find((r) => r.period === m)?.amount;

    const typed = month && amount !== '' && Number(amount) >= 0 ? Number(amount) : null;
    const amountFor = (m) => {
        if (typed !== null && m === month) return typed;
        if (isTicked(m)) return 0;
        return saved[m] > 0 ? saved[m] : undefined;
    };
    const preview = buildSchedule(balance, emi, current, amountFor);
    const before = buildSchedule(balance, emi, current, (m) => saved[m]);

    // months that can be changed: from last month (never before the loan) to the last EMI, at least a year ahead
    const start = loan.recovery?.startPeriod > earliest ? loan.recovery.startPeriod : earliest;
    const months = [];
    for (let k = 0; k < 36; k++) {
        const m = addMonths(start, k);
        if (m > addMonths(current, 11) && (!preview.last || m > preview.last)) break;
        months.push(m);
    }

    // the grid shows one calendar year, January to December
    const yearMonths = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
    const firstYear = Number(start.slice(0, 4));
    const lastYear = Number(months[months.length - 1].slice(0, 4));

    const toSkip = months.filter((m) => isTicked(m) && !skipped.includes(m));
    const toRestore = months.filter((m) => !isTicked(m) && skipped.includes(m));
    const unsaved = toSkip.length > 0 || toRestore.length > 0 || typed !== null;

    const apply = async (jobs) => {
        setBusy(true);
        const warnings = new Set();
        let done = 0;
        for (const [m, request] of jobs) {
            try {
                const res = await request();
                done++;
                (res.warnings || []).forEach((w) => warnings.add(`${label(m)}: ${w}`));
            } catch (error) {
                toast.error(`${label(m)}: ${error.message || 'failed'}`, { duration: 8000 });
            }
        }
        if (done) toast.success(`${done} month(s) updated`);
        warnings.forEach((w) => toast(w, { icon: '⚠️', duration: 8000 }));
        await onChanged();
        setBusy(false);
    };
    const put = (m, value) => [m, () => api.put(`/emis/${loan.id}/months/${m}`, { amount: value })];
    const remove = (m) => [m, () => api.delete(`/emis/${loan.id}/months/${m}`)];

    const saveSkips = async () => {
        await apply([...toSkip.map((m) => put(m, 0)), ...toRestore.map(remove)]);
        setChanges({});
    };
    const saveAmount = async () => {
        await apply([put(month, typed)]);
        setChanges(({ [month]: _, ...rest }) => rest);
        setMonth('');
        setAmount('');
    };

    const detail = [
        ['Total loan', rupees(total)],
        ['EMI per month', rupees(emi)],
        ['Recovered', rupees(total - balance)],
        ['Balance', rupees(balance)],
    ];

    return (
        <div className="p-6 space-y-3">
            <div className="grid grid-cols-4 gap-2">
                {detail.map(([name, value]) => (
                    <div key={name} className="rounded-lg bg-gray-50 border border-gray-200 px-2 py-1.5">
                        <p className="text-[10px] text-gray-500">{name}</p>
                        <p className="text-sm font-bold text-gray-800">{value}</p>
                    </div>
                ))}
            </div>
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs text-gray-700">
                {preview.last
                    ? <>Balance will be recovered in <b>{preview.count} EMI(s)</b>, last in <b>{label(preview.last)}</b>.</>
                    : balance > 0 ? 'Balance is not fully recovered with these months.' : 'Loan is fully recovered.'}
                {unsaved && preview.last !== before.last && before.last && <span className="block text-amber-700">Before this change: {label(before.last)}</span>}
                {unsaved && <span className="block font-semibold text-amber-700">Preview only: not saved yet.</span>}
            </div>

            <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-800">Tick the months to skip</h3>
                <div className="flex items-center gap-1 text-sm font-semibold text-gray-800">
                    <button type="button" aria-label="Previous year" disabled={year <= firstYear} onClick={() => setYear(year - 1)} className="p-1 rounded hover:bg-gray-100 disabled:opacity-30">
                        <ChevronLeft size={16} />
                    </button>
                    {year}
                    <button type="button" aria-label="Next year" disabled={year >= lastYear} onClick={() => setYear(year + 1)} className="p-1 rounded hover:bg-gray-100 disabled:opacity-30">
                        <ChevronRight size={16} />
                    </button>
                </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
                {yearMonths.map((m) => {
                    const open = months.includes(m);
                    const past = m < current;
                    const cut = past ? (isTicked(m) ? 0 : cutBefore(m)) : preview.cuts.get(m);
                    const skip = isTicked(m) && !(typed !== null && m === month);
                    const other = !skip && cut !== undefined && cut !== emi;
                    return (
                        <label key={m} className={`flex items-center gap-2 border rounded-lg px-2 py-1.5 ${open ? 'cursor-pointer' : 'opacity-40'} ${skip ? 'border-amber-500 bg-amber-50' : other ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                            <input type="checkbox" disabled={busy || !open} checked={isTicked(m)} onChange={(e) => setChanges({ ...changes, [m]: e.target.checked })} className="accent-amber-500" />
                            <span>
                                <span className="block text-sm text-gray-700">{label(m)}</span>
                                <span className={`block text-xs font-semibold ${skip ? 'text-amber-700' : other ? 'text-indigo-700' : 'text-gray-500'}`}>
                                    {skip ? '₹0 (skip)' : cut === undefined ? '—' : rupees(cut)}
                                </span>
                            </span>
                        </label>
                    );
                })}
            </div>
            <button type="button" disabled={busy || (!toSkip.length && !toRestore.length)} onClick={saveSkips} className="w-full px-4 py-2 rounded-lg bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 disabled:opacity-50">
                {busy ? 'Saving…' : toRestore.length ? 'Save skipped months' : `Skip selected months${toSkip.length ? ` (${toSkip.length})` : ''}`}
            </button>

            <div className="border-t border-gray-200 pt-3 space-y-2">
                <h3 className="text-sm font-bold text-gray-800">EMI amount for this month</h3>
                <p className="text-xs text-gray-500">Choose the month and type how much is being cut in it (up to the current month). Later months stay at {rupees(emi)} until the balance is over.</p>
                <div className="flex gap-2">
                    <select value={month} onChange={(e) => setMonth(e.target.value)} className="w-36 border border-gray-300 rounded-lg px-2 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500">
                        <option value="">Select month</option>
                        {months.filter((m) => m <= current).map((m) => <option key={m} value={m}>{label(m)}</option>)}
                    </select>
                    <input type="number" min="0" max={total} disabled={!month} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className="min-w-0 flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-50" />
                    <button type="button" disabled={busy || typed === null} onClick={saveAmount} className="px-4 py-2 rounded-lg border border-indigo-600 text-indigo-700 text-sm font-medium hover:bg-indigo-50 disabled:opacity-50">
                        Set
                    </button>
                </div>
                {typed !== null && typed > balance && <p className="text-xs text-amber-700">Only the balance {rupees(balance)} will be cut.</p>}
                {month && balance > 0 && (
                    <button type="button" disabled={busy} onClick={() => setAmount(String(balance))} className="text-xs font-semibold text-indigo-700 hover:underline">
                        Fill full balance ({rupees(balance)})
                    </button>
                )}
            </div>

            {plan.length > 0 && (
                <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg text-sm">
                    {plan.map((o) => (
                        <li key={o.period} className="flex items-center justify-between px-3 py-2">
                            <span className="text-gray-700">{label(o.period)}</span>
                            <span className="font-semibold">{Number(o.amount) === 0 ? 'Skipped' : rupees(o.amount)}</span>
                            <button type="button" disabled={busy} onClick={() => apply([remove(o.period)])} className="text-xs text-red-600 hover:underline">
                                Undo
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <button type="button" onClick={onBack} className="w-full px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50">
                Back
            </button>
        </div>
    );
};

export default EmiMonthPlan;
