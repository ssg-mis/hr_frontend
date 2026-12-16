import React, { useEffect, useMemo, useState } from 'react';
import { X, Loader2, AlertTriangle, Search, Download, ChevronsUpDown, ArrowUpRight } from 'lucide-react';
import { api } from '../../lib/api';
import { fmtDate } from '../../lib/dateFormat';
import { inr, num } from './dashboardUtils';

/** "2026-12-15 08:55:00" → "08:55 AM" (attendance is stored as IST wall clock) */
const clock = (v) => {
  const m = v && String(v).match(/(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!m) return '—';
  const h = Number(m[1]);
  return `${String(h % 12 || 12).padStart(2, '0')}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
};

const BADGE = {
  Active: 'bg-emerald-50 text-emerald-700', Approved: 'bg-emerald-50 text-emerald-700',
  Relieved: 'bg-gray-100 text-gray-600', Leave: 'bg-amber-50 text-amber-700', Overtime: 'bg-violet-50 text-violet-700',
  Resignation: 'bg-rose-50 text-rose-700', Advance: 'bg-sky-50 text-sky-700',
};

const show = (v, type) => {
  if (v === null || v === undefined || v === '') return '—';
  switch (type) {
    case 'money': return inr(v);
    case 'date': return fmtDate(v) || '—';
    case 'time': return clock(v);
    case 'hours': return `${num(v)} h`;
    case 'num': return num(v).toLocaleString('en-IN');
    case 'badge': return <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${BADGE[v] || 'bg-slate-100 text-slate-700'}`}>{v}</span>;
    default: return String(v);
  }
};
const RIGHT = new Set(['money', 'hours', 'num']);
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/**
 * The list behind a dashboard number. `query` = { kind, date?, month?, shiftId?, min?, max?, type? }.
 * Clicking a row that belongs to an employee calls onEmployee(id).
 */
export default function DrillModal({ query, branchId, departmentId, from, to, onClose, onEmployee }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(null);

  useEffect(() => {
    if (!query) return;
    let alive = true;
    setData(null); setError(null); setSearch(''); setSort(null);
    const p = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && p.set(k, v));
    if (branchId) p.set('branchId', branchId);
    if (departmentId) p.set('departmentId', departmentId);
    if (from && to) { p.set('from', from); p.set('to', to); }
    api.get(`/dashboard/drilldown?${p}`)
      .then((r) => alive && setData(r.data))
      .catch((e) => alive && setError(e.message || 'Failed to load details'));
    return () => { alive = false; };
  }, [query, branchId, departmentId, from, to]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const cols = data?.columns || [];
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    let r = (data?.rows || []).filter((row) => !s || cols.some((c) => String(row[c.key] ?? '').toLowerCase().includes(s)));
    if (sort) {
      const c = cols.find((x) => x.key === sort.key);
      r = [...r].sort((a, b) => (RIGHT.has(c?.type) ? num(a[sort.key]) - num(b[sort.key]) : String(a[sort.key] ?? '').localeCompare(String(b[sort.key] ?? ''))) * sort.dir);
    }
    return r;
  }, [data, cols, search, sort]);
  const totals = useMemo(() => {
    const t = {};
    cols.forEach((c) => { if (c.type === 'money' || c.type === 'hours') t[c.key] = list.reduce((s, r) => s + num(r[c.key]), 0); });
    return t;
  }, [cols, list]);

  const exportCsv = () => {
    const lines = [cols.map((c) => csvCell(c.label)).join(',')];
    list.forEach((r) => lines.push(cols.map((c) => csvCell(r[c.key])).join(',')));
    const blob = new Blob([`﻿${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(data?.title || 'details').replace(/[^\w]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (!query) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 backdrop-blur-sm p-0 md:p-8" onClick={onClose}>
      <div className="relative w-full max-w-6xl bg-white md:rounded-2xl shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{data?.title || 'Loading…'}</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {data ? `${list.length} record${list.length === 1 ? '' : 's'}` : ''}{data?.subtitle ? ` · ${data.subtitle}` : ''}
              {data?.rows?.[0]?.employeeId ? ' · click a row for full employee history' : ''}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Close"><X size={20} /></button>
        </div>

        {data && (
          <div className="flex flex-col sm:flex-row gap-2 px-6 py-3 border-b border-gray-100">
            <div className="flex-1 flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 focus-within:border-indigo-400">
              <Search size={16} className="text-gray-400" />
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search in this list…" className="flex-1 text-sm focus:outline-none" />
            </div>
            <button onClick={exportCsv} disabled={!list.length}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40">
              <Download size={15} /> Excel / CSV
            </button>
          </div>
        )}

        <div className="flex-1 overflow-auto">
          {error && <div className="m-6 flex items-center gap-2 text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm"><AlertTriangle size={18} /> {error}</div>}
          {!data && !error && <div className="flex items-center justify-center py-24 text-gray-500 gap-2"><Loader2 className="animate-spin" /> Loading…</div>}
          {data && (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-50 z-10">
                <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                  <th className="px-4 py-2 font-semibold w-10">#</th>
                  {cols.map((c) => (
                    <th key={c.key} className={`px-3 py-2 font-semibold whitespace-nowrap ${RIGHT.has(c.type) ? 'text-right' : ''}`}>
                      <button type="button" className="inline-flex items-center gap-1 hover:text-gray-800"
                        onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? -s.dir : RIGHT.has(c.type) ? -1 : 1 }))}>
                        {c.label} <ChevronsUpDown size={11} />
                      </button>
                    </th>
                  ))}
                  <th className="w-6" />
                </tr>
              </thead>
              <tbody>
                {list.map((r, i) => (
                  <tr key={`${r.employeeId ?? ''}-${i}`} onClick={() => r.employeeId && onEmployee(r.employeeId)}
                    className={`border-b border-gray-100 ${r.employeeId ? 'cursor-pointer hover:bg-indigo-50/60 group' : ''}`}>
                    <td className="px-4 py-2 text-gray-400 tabular-nums">{i + 1}</td>
                    {cols.map((c) => (
                      <td key={c.key} className={`px-3 py-2 ${RIGHT.has(c.type) ? 'text-right tabular-nums whitespace-nowrap' : ''} ${c.key === 'name' ? 'font-semibold text-gray-800 whitespace-nowrap' : 'text-gray-700'} ${c.key === 'company' ? 'text-xs text-gray-500 max-w-[200px] truncate' : ''}`}
                        title={c.key === 'company' || c.key === 'detail' || c.key === 'reason' ? r[c.key] || '' : undefined}>
                        {show(r[c.key], c.type)}
                      </td>
                    ))}
                    <td className="pr-3">{r.employeeId && <ArrowUpRight size={14} className="text-gray-300 group-hover:text-indigo-600" />}</td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={cols.length + 2} className="text-center text-gray-400 py-12">No records</td></tr>}
              </tbody>
              {Object.keys(totals).length > 0 && list.length > 0 && (
                <tfoot className="sticky bottom-0 bg-gray-50 font-bold text-gray-900">
                  <tr>
                    <td className="px-4 py-2" />
                    {cols.map((c, i) => (
                      <td key={c.key} className={`px-3 py-2 ${RIGHT.has(c.type) ? 'text-right tabular-nums whitespace-nowrap' : ''}`}>
                        {c.key in totals ? show(totals[c.key], c.type) : i === 0 ? 'Total' : ''}
                      </td>
                    ))}
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
