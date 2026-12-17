export interface IWeeklySavingsCardProps {
  listId: string;
  /** the list's lines as shown; the card waits until the saved copy matches */
  items: { id: string; qty: number }[];
}
