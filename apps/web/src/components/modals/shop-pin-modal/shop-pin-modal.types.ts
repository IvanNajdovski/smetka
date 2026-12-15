/** openModal(ModalTypeEnum.ShopPin, config) */
export interface IShopPinModalConfig {
  /** the pin or location in use, where the map opens */
  start?: { lat: number; lng: number };
  /** the pin placed on the map */
  onPin: (lat: number, lng: number) => void;
}

export interface IShopPinModalProps {
  config: IShopPinModalConfig;
  onClose: () => void;
}
