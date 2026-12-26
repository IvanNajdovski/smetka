import type { ITaxNumberReviewItem } from '@smetka/shared-types';

/** one number can wait for two chains */
export const taxNumberKey = (item: Pick<ITaxNumberReviewItem, 'taxNumber' | 'chainId'>) => `${item.taxNumber}|${item.chainId}`;

/** what still speaks against approving it, in words */
export const taxNumberDoubts = (item: ITaxNumberReviewItem): string[] => [
  ...(item.registers < 2 ? ['Read from one cash register only'] : []),
  ...(item.matchedItems === 0 ? ['No item on the receipt is in this chain’s price list'] : []),
  ...(item.isAiGuess ? ['Chain guessed by AI'] : []),
  ...(item.otherChains.length ? [`Also read for ${item.otherChains.join(', ')}`] : []),
];
