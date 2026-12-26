// Leave runs on the financial year, 1 April - 31 March, labelled by its starting year (same rule as the backend).
export const leaveYearOf = (value = new Date()) => {
  const d = new Date(value);
  return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
};

export const leaveYearLabel = (year) => `FY ${year}-${String((Number(year) + 1) % 100).padStart(2, '0')}`;
