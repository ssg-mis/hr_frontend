import { pfCapForMonth } from '../../lib/pfRules';

// Adjustment Payroll — copy, edit-recalculation and sync helpers.
// The formulas mirror the Payroll screen (monthly), but run on the adjusted values.
// Nothing here writes to the original payroll.

export const NUMERIC_FIELDS = [
  'periodDays', 'daysWorked', 'presentDays', 'woDays', 'unpaidLeaves', 'paidLeaves', 'otHrs',
  'basicRate', 'earnBasic', 'allowanceRate', 'earnAllowance', 'grossTotal', 'compensation', 'otAmount',
  'earnGross', 'epfWages', 'pfDeduction', 'lwfDeduction', 'esicDeduction', 'emiDeduction',
  'otherDeductions', 'absentDeduction', 'canteenDeduction', 'totalDeductions', 'netSalary',
  'diwaliBonus', 'netPayAmount',
  'advDifference', // salary difference vs original payroll — shown only, never deducted
];

export const TEXT_FIELDS = [
  'employeeCode', 'employeeName', 'uanNo', 'ipNo', 'paymentMode', 'bankAccountNo', 'ifscCode', 'remarks', 'status',
];

export const EDITABLE_FIELDS = [...NUMERIC_FIELDS, ...TEXT_FIELDS];

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n) => Math.round(n * 100) / 100;
const dash = (v) => (v === '—' || v === undefined || v === null ? '' : String(v));

// Monthly ADV for the days actually paid: 2000 a month, 15 of 30 days -> 1000; 0 days -> 0.
export const proratedAdv = (rate, row) => {
  const total = num(row?.periodDays);
  const paid = Math.max(0, num(row?.daysWorked));
  if (total <= 0 || paid >= total) return Math.round(num(rate));
  return Math.round((num(rate) * paid) / total);
};

// Derived fields in calculation order, each with the fields it depends on.
const DERIVED = [
  ['grossTotal', ['basicRate', 'allowanceRate'], (r) => r2(r.basicRate + r.allowanceRate)],
  ['earnBasic', ['basicRate', 'periodDays', 'daysWorked'], (r) =>
    r.periodDays > 0 && r.daysWorked < r.periodDays ? Math.round((r.basicRate / r.periodDays) * r.daysWorked) : r.basicRate],
  ['earnAllowance', ['allowanceRate', 'periodDays', 'daysWorked'], (r) =>
    r.allowanceRate <= 0 ? 0
      : r.periodDays > 0 && r.daysWorked < r.periodDays ? Math.round((r.allowanceRate / r.periodDays) * r.daysWorked) : r.allowanceRate],
  ['otAmount', ['otHrs', 'grossTotal', 'periodDays'], (r) => {
    const hourly = r.grossTotal > 0 && r.periodDays > 0 ? r.grossTotal / (r.periodDays * 8) : 0;
    return r.otHrs > 0 && hourly > 0 ? Math.round(r.otHrs * hourly) : 0;
  }],
  ['earnGross', ['earnBasic', 'earnAllowance', 'compensation', 'otAmount'], (r) =>
    Math.round(r.earnBasic + r.earnAllowance + r.compensation + r.otAmount)],
  ['epfWages', ['earnBasic'], (r) => Math.round(Math.min(pfCapForMonth(r.period), r.earnBasic))],
  ['pfDeduction', ['epfWages'], (r) => (r.pfApplicable ? Math.round(r.epfWages * 0.12) : 0)],
  ['esicDeduction', ['earnGross', 'grossTotal'], (r) =>
    r.esicApplicable && r.grossTotal <= 21000 ? Math.ceil(r.earnGross * 0.0075) : 0],
  ['totalDeductions', ['pfDeduction', 'lwfDeduction', 'esicDeduction', 'emiDeduction', 'otherDeductions', 'absentDeduction', 'canteenDeduction'], (r) =>
    Math.round(r.pfDeduction + r.lwfDeduction + r.esicDeduction + r.emiDeduction + r.otherDeductions + r.absentDeduction + r.canteenDeduction)],
  ['netSalary', ['earnGross', 'totalDeductions'], (r) => Math.max(0, r.earnGross - r.totalDeductions)],
  ['netPayAmount', ['netSalary', 'diwaliBonus'], (r) => r.netSalary + r.diwaliBonus],
  // This month's ADV = monthly ADV x paid days / total days. Rows without a monthly ADV (older months) keep theirs.
  ['advDifference', ['advRate', 'daysWorked', 'periodDays'], (r) => (r.advRate == null ? r.advDifference : proratedAdv(r.advRate, r))],
];

export const DERIVED_FIELDS = DERIVED.map(([f]) => f);

// Recalculate everything downstream of `changed` fields. Fields the admin edited directly stay as typed.
export const cascade = (row, changed) => {
  const out = { ...row };
  const dirty = new Set(changed);
  const pinned = new Set(out.editedFields || []);
  for (const [field, deps, calc] of DERIVED) {
    if (pinned.has(field) || !deps.some((d) => dirty.has(d))) continue;
    const next = calc(out);
    if (next !== out[field]) {
      out[field] = next;
      dirty.add(field);
    }
  }
  return out;
};

const snapshotOf = (row) => ({ ...Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, row[f]])), advRate: row.advRate ?? null });

// "2026-09" -> "2026-08". Used to carry the ADV balance into a brand-new month's row.
export const prevMonthPeriod = (period) => {
  const m = /^(\d{4})-(\d{2})$/.exec(String(period || '').trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

// Payroll screen row (mapSavedPayrollRunToRow output) -> adjustment row.
export const toAdjustmentRow = (p) => {
  const isBank = String(p.paymentMode || p.payMode || 'CASH').toUpperCase().includes('BANK');
  const row = {
    employeeId: Number(p.employeeId),
    employeeCode: p.employeeCode || '',
    employeeName: p.employeeName || '',
    department: p.department || '',
    branchId: p.branchId ?? null,
    branchName: dash(p.branchName),
    uanNo: dash(p.uanNo),
    ipNo: dash(p.ipNo),
    periodDays: num(p.periodDays),
    daysWorked: num(p.daysWorked),
    presentDays: num(p.presentDays),
    woDays: num(p.woDays),
    unpaidLeaves: num(p.unpaidLeaves),
    paidLeaves: num(p.paidLeaves),
    otHrs: num(p.otHrs),
    basicRate: num(p.basicRate || p.basicPay),
    earnBasic: num(p.earnBasic ?? p.basicPay),
    allowanceRate: num(p.allowanceRate),
    earnAllowance: num(p.earnAllowance ?? p.allowance),
    grossTotal: num(p.grossTotal),
    compensation: num(p.compensation),
    otAmount: num(p.otAmount),
    earnGross: num(p.earnGross ?? p.grossSalary),
    epfWages: num(p.epfWages),
    pfDeduction: num(p.pfDeduction),
    lwfDeduction: num(p.lwfDeduction),
    esicDeduction: num(p.esicDeduction),
    emiDeduction: num(p.emiDeduction),
    otherDeductions: num(p.otherDeductions),
    absentDeduction: 0, // ABSENT cut is disabled in payroll (always 0.00)
    canteenDeduction: Math.round(num(p.canteenDeduction)),
    totalDeductions: num(p.totalDeductions),
    netSalary: num(p.netSalary),
    diwaliBonus: num(p.diwaliBonus),
    netPayAmount: num(p.netPayAmount ?? p.netSalary),
    advDifference: 0,
    advRate: null, // monthly ADV; set when the month is synced (carried from last month)
    paymentMode: isBank ? 'BANK' : 'CASH',
    bankAccountNo: dash(p.bankAccountNo),
    ifscCode: dash(p.ifscCode),
    remarks: p.remarks || '',
    status: p.status || 'Draft',
    pfApplicable: num(p.pfDeduction) > 0,
    esicApplicable: num(p.esicDeduction) > 0,
    editedFields: [],
  };
  row.originalValues = snapshotOf(row);
  return row;
};

// DB row (numeric strings) -> working row (numbers).
export const fromDbRow = (d) => {
  const row = { ...d };
  for (const f of NUMERIC_FIELDS) row[f] = num(d[f]);
  for (const f of TEXT_FIELDS) row[f] = d[f] ?? '';
  row.advRate = d.advRate === null || d.advRate === undefined || d.advRate === '' ? null : num(d.advRate);
  row.editedFields = Array.isArray(d.editedFields) ? d.editedFields : [];
  row.originalValues = d.originalValues || snapshotOf(row);
  return row;
};

const sameValue = (a, b) => (typeof a === 'number' || typeof b === 'number' ? num(a) === num(b) : String(a ?? '') === String(b ?? ''));

// Admin edits one cell: mark it edited (or un-mark if back to original) and recalc downstream.
export const applyEdit = (row, field, rawValue) => {
  const isNum = NUMERIC_FIELDS.includes(field);
  const value = isNum ? r2(num(rawValue)) : String(rawValue ?? '');
  const edited = new Set(row.editedFields || []);
  if (sameValue(value, row.originalValues?.[field])) edited.delete(field);
  else edited.add(field);
  const next = { ...row, [field]: value, editedFields: [...edited] };
  return isNum ? cascade(next, [field]) : next;
};

// Put one cell back to its copied value and recalc downstream.
export const revertCell = (row, field) => {
  const next = {
    ...row,
    [field]: row.originalValues?.[field] ?? row[field],
    editedFields: (row.editedFields || []).filter((f) => f !== field),
  };
  return NUMERIC_FIELDS.includes(field) || field === 'advRate' ? cascade(next, [field]) : next;
};

export const resetRow = (row) => ({ ...row, ...(row.originalValues || {}), editedFields: [] });

// Cells that stay as set in the adjustment until changed again (month-specific cells such as days/OT/deductions never carry).
// Salary rates are NOT carried: extra salary over the payroll lives only in ADV (see carriedAdvFrom).
export const CARRY_FIELDS = ['uanNo', 'ipNo', 'bankAccountNo', 'ifscCode', 'paymentMode', 'remarks'];

const RATE_FIELDS = ['basicRate', 'allowanceRate'];

// Extra monthly salary hidden in edited BASIC/ALLOW rates (older months were adjusted that way).
export const rateExtraOf = (row) => {
  const edited = new Set(row?.editedFields || []);
  const o = row?.originalValues || {};
  return RATE_FIELDS.reduce((sum, f) => (edited.has(f) ? sum + (num(row[f]) - num(o[f])) : sum), 0);
};

// Monthly ADV a new month starts with: last month's monthly ADV (or, for older rows, its ADV)
// + any extra that was put into edited rates. "Payroll 5000, adjusted 7000" -> 2000 a month until changed.
export const carriedAdvFrom = (prev) =>
  r2((prev?.advRate == null ? num(prev?.advDifference) : num(prev.advRate)) + rateExtraOf(prev));

// Monthly ADV shown for a row: its rate, or (older rows without one) its stored ADV
export const monthlyAdvOf = (row) => (row?.advRate == null ? num(row?.advDifference) : num(row.advRate));

// Give a freshly copied row its monthly ADV (not marked as an edit) and this month's prorated ADV.
export const withAdvRate = (row, rate) => {
  const advRate = r2(num(rate));
  const advDifference = proratedAdv(advRate, row);
  return { ...row, advRate, advDifference, originalValues: { ...(row.originalValues || {}), advRate, advDifference } };
};

// Admin sets the monthly ADV: kept for later months, this month's ADV recalculated by paid days.
export const setAdvRate = (row, rawValue) => {
  const value = r2(num(rawValue));
  const edited = new Set(row.editedFields || []);
  if (row.originalValues && row.originalValues.advRate != null && num(row.originalValues.advRate) === value) edited.delete('advRate');
  else edited.add('advRate');
  edited.delete('advDifference'); // ADV follows the monthly amount again
  return cascade({ ...row, advRate: value, editedFields: [...edited] }, ['advRate']);
};

// "ADJ. GROSS" cell = payroll gross + monthly ADV. Typing a new adjusted gross sets the monthly ADV to the difference.
export const setAdjustedGross = (row, rawValue) => setAdvRate(row, r2(num(rawValue) - num(row.grossTotal)));

// New month's row (copied from payroll) + previous month's adjustment row -> keep what was edited there.
// Carried cells stay marked as edited, so they keep carrying into the following months.
export const carryForwardEdits = (row, prev) => {
  const fields = CARRY_FIELDS.filter((f) => (prev.editedFields || []).includes(f));
  if (!fields.length) return row;
  const next = { ...row, editedFields: [...new Set([...(row.editedFields || []), ...fields])] };
  for (const f of fields) next[f] = prev[f];
  return cascade(next, fields.filter((f) => NUMERIC_FIELDS.includes(f)));
};
