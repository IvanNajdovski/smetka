/**
 * Finds a receipt's store from its header when the fiscal device isn't known
 * yet: the store whose address (street and house number) is printed in the
 * header. A receipt that names two stores' addresses, or none, gets no
 * store; the chain alone still resolves its lines.
 */

export interface IStoreAddress {
  id: string;
  address: string;
  name?: string | null;
}

// street-type and number words that one side prints and the other doesn't
// ("ул. Христо Татарчев бр. 47 В" vs "ХРИСТО ТАТАРЧЕВ 47 В-СКОПЈЕ")
const FILLER_WORDS_RE = /(^|\s)(УЛ|УЛИЦА|БР|БРОЈ|БУЛ|БУЛЕВАР)\.?(?=\s|\d|$)/g;

// the line that starts the branch's own part of the header ("ПОДРУЖНИЦА КАМ
// МАРКЕТ БР.24", "ПОД.СУПЕР ТИНЕКС ЕАСТ ГАТЕ"); above it is the company's seat
const BRANCH_LINE_RE = /^(ПОДРУЖНИЦА|ПОД\.)/;

// Ramstore prints its seat with no branch marker below it (receipt #0180,
// Capital Mall): only the lines after it are the store's
const RAMSTORE_SEAT = 'СВКИРИЛИМЕТОДИЈ13';

/** Upper case, filler words dropped, then only letters and digits: "ХРИСТОТАТАРЧЕВ47В". */
export function normalizeAddress(text: string): string {
  return text
    .toUpperCase()
    .replace(FILLER_WORDS_RE, ' ')
    .replace(/[^0-9A-ZА-ЯЃЌЉЊЏЅЈ]/g, '');
}

/** A store's address as a header would print it: notes in brackets dropped ("(East Gate Mall)"). */
const storeAddressKey = (address: string) => normalizeAddress(address.replace(/\([^)]*\)/g, ' '));

/**
 * The one store whose address appears in the header, or undefined. A chain
 * with a single store (dm's national price list, Eurofarm online) needs no
 * address. Store addresses without a house number are skipped: Zegin's are
 * just branch names ("К.ВОДА 1", "МОЈА АПТЕКА"), and "МОЈА АПТЕКА" is printed
 * on every Moja Apteka receipt.
 *
 * The branch's own lines (from "ПОДРУЖНИЦА"/"ПОД." on) are tried first: the
 * company's registered seat above them can be another store's address (Tinex
 * prints Васил Ѓоргов 16, its Zebra store, on an East Gate receipt). Two
 * stores at one address (Vero 9 and Џамбо 1) are told apart by a store name
 * with a number printed in the header ("СУПЕРМАРКЕТ ВЕРО 9"). Ramstore's seat
 * line is never tried, so an unknown address gives no store, not the seat's.
 */
export function matchStoreByAddress(headerLines: string[], stores: IStoreAddress[]): string | undefined {
  if (stores.length === 1) return stores[0].id;
  const branchAt = headerLines.findIndex((line) => BRANCH_LINE_RE.test(line.trim().toUpperCase()));
  const seatAt = headerLines.findIndex((line) => normalizeAddress(line).startsWith(RAMSTORE_SEAT));
  const sections = seatAt >= 0 ? [headerLines.slice(seatAt + 1)] : branchAt > 0 ? [headerLines.slice(branchAt), headerLines] : [headerLines];
  for (const lines of sections) {
    const header = normalizeAddress(lines.join(' '));
    let hits = stores.filter((store) => {
      const address = storeAddressKey(store.address);
      return /\d/.test(address) && /[А-ЯA-Z]{4}/.test(address) && header.includes(address);
    });
    if (hits.length > 1) {
      const named = hits.filter((store) => {
        const name = normalizeAddress(store.name ?? '');
        return /\d/.test(name) && /[А-ЯA-Z]{3}/.test(name) && header.includes(name);
      });
      if (named.length === 1) hits = named;
    }
    if (hits.length === 1) return hits[0].id;
    if (hits.length > 1) return undefined;
  }
  return undefined;
}
