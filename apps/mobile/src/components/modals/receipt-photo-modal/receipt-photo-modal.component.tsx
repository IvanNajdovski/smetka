import { Image } from 'expo-image';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';

import type { IReceiptPhotoModalProps } from './receipt-photo-modal.types';

// One of the scan's photos at full size, to see whether it's sharp; while
// photos are still being taken it can be taken again or deleted from here
export const ReceiptPhotoModal = ({ uris, index, onClose, onRetake, onRemove }: IReceiptPhotoModalProps) => {
  const t = useTranslations('Capture');
  const tCommon = useTranslations('Common');
  const uri = index === undefined ? undefined : uris[index];

  if (index === undefined || !uri) return null;

  const title = t('photoOf', { number: index + 1, count: uris.length });

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between gap-4 px-5 py-3">
          <Text accessibilityRole="header" className="flex-1 text-base font-medium text-foreground">
            {title}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text className="text-base text-teal">{tCommon('close')}</Text>
          </Pressable>
        </View>
        <View className="mx-5 mb-4 flex-1 overflow-hidden rounded-card bg-surface">
          <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel={title} />
        </View>
        {onRetake && onRemove ? (
          <View className="gap-4 px-5 pb-5">
            <ActionButton
              label={t('retake')}
              variant="secondary"
              onPress={() => {
                onClose();
                onRetake(index);
              }}
            />
            <View className="items-center">
              <ConfirmButton
                key={uri}
                label={t('deletePhoto')}
                confirmLabel={t('deletePhotoConfirm')}
                onConfirm={() => {
                  onClose();
                  onRemove(index);
                }}
              />
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
};
