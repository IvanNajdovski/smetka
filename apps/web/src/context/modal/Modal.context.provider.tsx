'use client';

import { useCallback, useMemo, useState } from 'react';

import { ModalContext } from './Modal.context';
import type { IModalConfigByType, IModalProviderProps, ModalTypeEnum, TOpenModal } from './Modal.context.types';

// one modal at a time, opened by type from anywhere with useModal();
// ModalRenderer (a sibling of the children in Providers) renders it
export const ModalProvider = ({ children }: IModalProviderProps) => {
  const [current, setCurrent] = useState<TOpenModal | null>(null);

  const openModal = useCallback(<TType extends ModalTypeEnum>(type: TType, config: IModalConfigByType[TType]) => {
    setCurrent({ type, config } as TOpenModal);
  }, []);
  const closeModal = useCallback(() => setCurrent(null), []);

  const value = useMemo(() => ({ current, openModal, closeModal }), [current, openModal, closeModal]);

  return <ModalContext.Provider value={value}>{children}</ModalContext.Provider>;
};
