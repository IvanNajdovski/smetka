/** openModal(ModalTypeEnum.RenameList, config) */
export interface IRenameListModalConfig {
  /** the list's name now */
  name: string;
  onSave: (name: string) => void;
}

export interface IRenameListModalProps {
  config: IRenameListModalConfig;
  onClose: () => void;
}
