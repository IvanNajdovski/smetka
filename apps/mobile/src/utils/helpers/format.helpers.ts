const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** 1234.5 -> "1.234,50 ден." — Macedonian number format (comma decimal, dot thousands), same as the receipts themselves. */
export const formatDenars = (amount: number): string => {
  const [whole, fraction] = Math.abs(amount).toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${amount < 0 ? '-' : ''}${grouped},${fraction} ден.`;
};

/** ISO timestamp -> "28.08.2026", in the device's local time zone. */
export const formatDate = (iso: string): string => {
  const date = new Date(iso);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${date.getFullYear()}`;
};

/** "2026-09" -> "September 2026". */
export const formatMonth = (month: string): string => {
  const [year, monthNumber] = month.split('-');
  const name = MONTH_NAMES[Number(monthNumber) - 1];
  return name ? `${name} ${year}` : month;
};

/** 1 -> "1", 0.75 -> "0,75" (weighed items), 2.5 -> "2,5". */
export const formatQty = (qty: number): string =>
  String(Number(qty.toFixed(3))).replace('.', ',');
