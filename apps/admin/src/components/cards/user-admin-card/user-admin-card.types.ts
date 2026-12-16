import type { IAdminUser } from '@smetka/shared-types';

export interface IUserAdminCardProps {
  user: IAdminUser;
  /** the signed-in admin: their own card can't be disabled, demoted or deleted */
  isSelf: boolean;
}
