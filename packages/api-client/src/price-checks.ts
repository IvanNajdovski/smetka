import { PriceRecordEnum, PriceVerdictEnum, type IPriceRecord, type IProductPriceCheck, type IProductPriceChecks } from '@smetka/shared-types';
import { PRICE_CHECKS_MAX_IDS } from '@smetka/validation';

/** cards that appear within this time share a request */
const GATHER_MS = 30;

interface IWaiting {
  resolve: (check: IProductPriceCheck | null) => void;
  reject: (error: unknown) => void;
}

/**
 * One product's price check at a time for the caller (a card asks for its
 * own), one request for all the cards that ask together. null: no answer.
 */
export function priceCheckLoader(fetchChecks: (ids: string[]) => Promise<IProductPriceChecks>) {
  let waiting = new Map<string, IWaiting[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const send = () => {
    const asked = [...waiting];
    waiting = new Map();
    timer = undefined;
    for (let i = 0; i < asked.length; i += PRICE_CHECKS_MAX_IDS) {
      const part = asked.slice(i, i + PRICE_CHECKS_MAX_IDS);
      fetchChecks(part.map(([id]) => id)).then(
        ({ checks }) => part.forEach(([id, callers]) => callers.forEach((c) => c.resolve(checks[id] ?? null))),
        (error: unknown) => part.forEach(([, callers]) => callers.forEach((c) => c.reject(error))),
      );
    }
  };

  return (id: string): Promise<IProductPriceCheck | null> =>
    new Promise((resolve, reject) => {
      waiting.set(id, [...(waiting.get(id) ?? []), { resolve, reject }]);
      timer ??= setTimeout(send, GATHER_MS);
    });
}

/**
 * Whether the check is about this price. The two are loaded apart: a check
 * from before a price change says nothing about the new one.
 */
export function isCheckOf(
  check: IProductPriceCheck | null | undefined,
  price: number | undefined,
): check is IProductPriceCheck {
  return !!check && price !== undefined && Math.round(check.price * 100) === Math.round(price * 100);
}

/** the text for a record, in each app's own namespace: "Lowest in {months} months" */
export type TPriceRecordKey = `${PriceRecordEnum}${'Days' | 'Months' | 'Since'}`;

/** one month is said as the 30 days it is */
export function priceRecordKey(record: IPriceRecord): TPriceRecordKey {
  return `${record.kind}${record.since ? 'Since' : record.months === 1 ? 'Days' : 'Months'}`;
}

/**
 * What a card says about its price: only an unusual one, and only when the
 * card's price is the product's lowest today (a promotion at a dearer chain
 * isn't "the lowest in 30 days"). A `record` says more, so it goes first.
 */
export function cardVerdict(
  check: IProductPriceCheck | null | undefined,
  price: number,
): Exclude<PriceVerdictEnum, PriceVerdictEnum.Usual> | undefined {
  return isCheckOf(check, price) && check.verdict !== PriceVerdictEnum.Usual ? check.verdict : undefined;
}
