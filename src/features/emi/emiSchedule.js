export const addMonths = (month, k) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + k, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * What payroll will cut month by month from `from` until the balance is over.
 * amountFor(month) gives that month's own figure (0 = skip) or undefined for the normal EMI.
 */
export const buildSchedule = (balance, emi, from, amountFor) => {
    const cuts = new Map();
    let left = balance;
    let last = null;
    for (let k = 0; k < 600 && left > 0; k++) {
        const month = addMonths(from, k);
        const cut = Math.min(amountFor(month) ?? emi, left);
        cuts.set(month, cut);
        left = Math.round((left - cut) * 100) / 100;
        if (cut > 0) last = month;
    }
    return { cuts, last: left > 0 ? null : last, count: [...cuts.values()].filter((c) => c > 0).length };
};
