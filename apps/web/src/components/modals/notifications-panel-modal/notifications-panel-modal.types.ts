/** openModal(ModalTypeEnum.NotificationsPanel, {}): the header bell's slide-out inbox */
export type TNotificationsPanelModalConfig = Record<string, never>;

export interface INotificationsPanelModalProps {
  config: TNotificationsPanelModalConfig;
  onClose: () => void;
}
