export interface IScanInviteCardProps {
  isSignedIn: boolean;
  /** saved receipts, none of which counts as spending: their totals couldn't be checked */
  uncounted: number;
}
