export interface ISeasonLinkProps {
  /** the link's look: the desktop nav's or the mobile menu's row */
  className: string;
  /** wraps the link (the mobile menu's CloseButton), else a plain Link */
  asCloseButton?: boolean;
}
