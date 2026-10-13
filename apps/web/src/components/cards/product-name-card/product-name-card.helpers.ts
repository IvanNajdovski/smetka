/** The judge model's name from an "llm worse: <name>" / "llm same: <name>"
 *  review note, so it can be taken with one click. */
export const judgeSuggestion = (review: string): string | undefined => {
  const match = /llm (?:worse|same):\s*(.+?)\s*(?:;|$)/i.exec(review);
  return match?.[1] || undefined;
};
