export interface IUserMenuProps {
  email: string;
  /** shows the Admin link */
  isAdmin: boolean;
  onLogout: () => void;
}
