/** openModal(ModalTypeEnum.ProductAlerts, config): one followed product's alerts */
export interface IProductAlertsModalConfig {
  goldProductId: string;
  name: string;
}

export interface IProductAlertsModalProps {
  config: IProductAlertsModalConfig;
  onClose: () => void;
}
