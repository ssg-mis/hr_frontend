import React from 'react';

/** Validated categorical slots (fixed order — never cycled). Single-series magnitude uses slot 1. */
export const SERIES = ['#257de0', '#f47230', '#00b894'];

export const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** ₹ in Indian grouping; compact → ₹77.4 L / ₹1.2 Cr */
export const inr = (v, compact = false) => {
  const n = num(v);
  if (compact) {
    const a = Math.abs(n);
    if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
    if (a >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
    if (a >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
  }
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};

/** Recharts tooltip: label + one row per series, values in text ink with a colour key */
export const ChartTip = ({ active, payload, label, fmt = (v) => v, extra }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-xs">
      <div className="font-semibold text-gray-800 mb-1">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-gray-700">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color || p.fill }} />
          <span className="text-gray-500">{p.name}</span>
          <span className="ml-auto font-semibold tabular-nums">{fmt(p.value, p)}</span>
        </div>
      ))}
      {extra && extra(payload[0]?.payload)}
    </div>
  );
};
