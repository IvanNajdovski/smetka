/** openModal(ModalTypeEnum.RequestChain, config) */
export interface IRequestChainModalConfig {
  /** which side the form opens on: a shopper's request (default) or an owner's */
  requester?: 'shopper' | 'owner';
}

export interface IRequestChainModalProps {
  config: IRequestChainModalConfig;
  onClose: () => void;
}
