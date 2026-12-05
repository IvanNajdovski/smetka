/** openModal(ModalTypeEnum.ShareList, config) */
export interface IShareListModalConfig {
  /** the saved list to share */
  listId: string;
}

export interface IShareListModalProps {
  config: IShareListModalConfig;
  onClose: () => void;
}
