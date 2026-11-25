// Macedonian style, by hand: Intl's mk-MK data differs between Node and the
// browser ("65.5" vs "65,5"), which breaks hydration on server-rendered
// pages. Whole denars print without decimals; a median between two prices
// keeps up to two ("65,5 ден"); thousands get a dot ("1.299 ден").
export const formatDenars = (value: number): string => {
  const fixed = Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${fraction ? `${grouped},${fraction}` : grouped} ден`;
};
