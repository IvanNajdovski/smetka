/**
 * Finds a receipt's store from its header when the fiscal device isn't known
 * yet: the store whose address (street and house number) is printed in the
 * header. A receipt that names two stores' addresses, or none, gets no
 * store; the chain alone still resolves its lines.
 */

export interface IStoreAddress {
  id: string;
  address: string;
}

// street-type and number words that one side prints and the other doesn't
// ("ул. Христо Татарчев бр. 47 В" vs "ХРИСТО ТАТАРЧЕВ 47 В-СКОПЈЕ")
const FILLER_WORDS_RE = /(^|\s)(УЛ|УЛИЦА|БР|БРОЈ|БУЛ|БУЛЕВАР)\.?(?=\s|\d|$)/g;

/** Upper case, filler words dropped, then only letters and digits: "ХРИСТОТАТАРЧЕВ47В". */
export function normalizeAddress(text: string): string {
  return text
    .toUpperCase()
    .replace(FILLER_WORDS_RE, ' ')
    .replace(/[^0-9A-ZА-ЯЃЌЉЊЏЅЈ]/g, '');
}

/**
 * The one store whose address appears in the header, or undefined. A chain
 * with a single store (dm's national price list, Eurofarm online) needs no
 * address. Store addresses without a house number are skipped: Zegin's are
 * just branch names ("К.ВОДА 1", "МОЈА АПТЕКА"), and "МОЈА АПТЕКА" is printed
 * on every Moja Apteka receipt.
 */
export function matchStoreByAddress(headerLines: string[], stores: IStoreAddress[]): string | undefined {
  if (stores.length === 1) return stores[0].id;
  const header = normalizeAddress(headerLines.join(' '));
  const hits = stores.filter((store) => {
    const address = normalizeAddress(store.address);
    return /\d/.test(address) && /[А-ЯA-Z]{4}/.test(address) && header.includes(address);
  });
  return hits.length === 1 ? hits[0].id : undefined;
}
