import type { IStoreHoursDay, IStoreHoursReviewItem } from '@smetka/shared-types';
import type { TSetStoreHoursInput } from '@smetka/validation';
import type { IDayForm, TWeekForm } from './store-hours-card.types';

/** a source's day as text: "08:00–21:30", "closed", "—" (unknown) */
export const dayText = (days: IStoreHoursDay[], weekday: number): string => {
  const d = days.find((x) => x.weekday === weekday);
  if (!d) return '—';
  if (!d.periods.length) return 'closed';
  return d.periods.map((p) => `${p.opens}–${p.closes}`).join(', ');
};

export const formFrom = (days: IStoreHoursDay[]): TWeekForm => {
  const form: TWeekForm = {};
  for (let w = 1; w <= 7; w++) {
    const d = days.find((x) => x.weekday === w);
    form[w] = d ? { closed: d.periods.length === 0, periods: d.periods.map((p) => ({ ...p })) } : { closed: false, periods: [] };
  }
  return form;
};

/** the week the form starts with: yours, else the chain's, else Google's */
export const initialForm = (item: IStoreHoursReviewItem): TWeekForm =>
  formFrom(item.manual.length ? item.manual : item.site.length ? item.site : item.google);

/** "8" -> "08:00", "7.30" / "7,30" / "730" -> "07:30"; undefined when unreadable */
export const normalizeTime = (raw: string): string | undefined => {
  const t = raw.trim().replace(/[.,h]/g, ':');
  const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(t);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 24 || min > 59 || (h === 24 && min)) return undefined;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

/** the form as the API's days, or an error naming the first bad weekday */
export const formToDays = (form: TWeekForm, label: (day: number) => string): { days?: TSetStoreHoursInput['days']; error?: string } => {
  const days: TSetStoreHoursInput['days'] = [];
  for (let w = 1; w <= 7; w++) {
    const d: IDayForm = form[w];
    if (d.closed) {
      days.push({ weekday: w, periods: [] });
      continue;
    }
    const filled = d.periods.filter((p) => p.opens.trim() || p.closes.trim());
    if (!filled.length) continue;
    const periods = [];
    for (const p of filled) {
      const opens = normalizeTime(p.opens);
      const closes = normalizeTime(p.closes);
      if (!opens || !closes || opens >= closes) return { error: `${label(w)}: times must be HH:MM, opening before closing` };
      periods.push({ opens, closes });
    }
    days.push({ weekday: w, periods });
  }
  return { days };
};

/** a day the chain and Google both know and disagree on */
export const differs = (item: IStoreHoursReviewItem, weekday: number): boolean => {
  const a = dayText(item.site, weekday);
  const b = dayText(item.google, weekday);
  return a !== '—' && b !== '—' && a !== b;
};

export const mapsUrl = (item: IStoreHoursReviewItem): string | undefined => {
  if (item.googlePlaceId) return `https://www.google.com/maps/place/?q=place_id:${item.googlePlaceId}`;
  if (item.lat !== undefined && item.lng !== undefined) return `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`;
  const q = [item.chainName, item.name, item.address, item.town].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
};
