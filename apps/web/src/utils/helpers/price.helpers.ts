// By hand, per locale: Intl's data differs between Node and the browser
// ("65.5" vs "65,5" for mk-MK), which breaks hydration on server-rendered
// pages. Whole denars print without decimals; a median between two prices
// keeps up to two. Macedonian and Albanian group with a dot and use a
// decimal comma ("1.299 ден", "65,5 den"); English the other way round
// ("1,299 den", "65.5 den").
const DENAR_FORMAT: Record<string, { group: string; decimal: string; unit: string }> = {
  mk: { group: '.', decimal: ',', unit: 'ден' },
  sq: { group: '.', decimal: ',', unit: 'den' },
  en: { group: ',', decimal: '.', unit: 'den' },
};

// the number alone, grouped and with the locale's decimal mark
const formatAmount = (value: number, locale: string): string => {
  const f = DENAR_FORMAT[locale] ?? DENAR_FORMAT.mk;
  const fixed = Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, f.group);
  return fraction ? `${grouped}${f.decimal}${fraction}` : grouped;
};

/** a count grouped by hand ("2.631" / "2,631"): ICU's # and {n, number} go
 *  through Intl and print differently in Node and Chrome for mk/sq */
export const formatCount = (value: number, locale = 'mk'): string => formatAmount(value, locale);

export const formatDenars = (value: number, locale = 'mk'): string =>
  `${formatAmount(value, locale)} ${(DENAR_FORMAT[locale] ?? DENAR_FORMAT.mk).unit}`;

/** "49–89 ден": the unit once */
export const formatDenarRange = (low: number, high: number, locale = 'mk'): string =>
  `${formatAmount(low, locale)}–${formatDenars(high, locale)}`;
