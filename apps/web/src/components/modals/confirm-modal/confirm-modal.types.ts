/** openModal(ModalTypeEnum.Confirm, config): a yes/no for a step that can't be undone */
export interface IConfirmModalConfig {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  /** red confirm button (deleting) */
  isDanger?: boolean;
  /** may be async: the dialog waits, then closes */
  onConfirm: () => unknown;
}

export interface IConfirmModalProps {
  config: IConfirmModalConfig;
  onClose: () => void;
}
