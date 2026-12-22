import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';

import type { ISaveListModalProps } from './save-list-modal.types';

// Shopping's "Save as list": the trip's products as a new list, named first
export const SaveListModal = ({ name: initial, onSave, onClose }: ISaveListModalProps) => {
  const t = useTranslations('Shop');
  const list = useTranslations('List');
  const [name, setName] = useState(initial);
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    setIsSaving(true);
    try {
      await onSave(name.trim());
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessible={false} onPress={onClose} className="flex-1 bg-black/40" />
      <SafeAreaView edges={['bottom']} className="gap-4 rounded-t-card bg-background p-5">
        <FormField label={list('renameLabel')} value={name} onChange={(v) => setName(v.slice(0, 60))} />
        <View className="flex-row gap-3">
          <View className="flex-1">
            <ActionButton label={t('close')} variant="secondary" onPress={onClose} />
          </View>
          <View className="flex-1">
            <ActionButton
              label={t('saveAsList')}
              loading={isSaving}
              disabled={!name.trim()}
              onPress={() => void save()}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
};
