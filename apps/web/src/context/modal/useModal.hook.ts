import { useContext } from 'react';

import { ModalContext } from './Modal.context';

/** openModal(ModalTypeEnum.X, config) / closeModal(); rendering is ModalRenderer's job */
export const useModal = () => {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error('useModal must be used within a ModalProvider');
  }
  const { openModal, closeModal } = context;
  return { openModal, closeModal };
};
