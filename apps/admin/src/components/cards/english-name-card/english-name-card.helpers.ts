/** The other model's name from a "second opinion: <name>" review note, so
 *  it can be taken with one click. */
export const secondOpinionName = (review: string): string | undefined => {
  const match = /second opinion:\s*(.+?)\s*(?:;|$)/i.exec(review);
  return match?.[1] || undefined;
};
