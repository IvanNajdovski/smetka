import type { IListPreferences } from '@smetka/shared-types';

/** openModal(ModalTypeEnum.RenameList, config) */
export interface IRenameListModalConfig {
  /** the list's name now, or the name suggested for a new list */
  name: string;
  /** naming a list about to be created: "Name your list" and Create, saved even unchanged */
  requireMarket?: boolean;
  isNew?: boolean;
  preferences?: IListPreferences;
  onSave: (name: string, preferences: IListPreferences) => void;
}

export interface IRenameListModalProps {
  config: IRenameListModalConfig;
  onClose: () => void;
}
