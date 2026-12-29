import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';

import type { IDiscountCheckProps } from './discount-check.types';

// "Not a real discount" under a chain's name, when its promotion names an
// old price it didn't really charge before (apps/web's discount-check). A
// tap opens what it usually cost there before the promotion
export const DiscountCheck = ({ offer }: IDiscountCheckProps) => {
  const { locale } = useLocale();
  const t = useTranslations('DiscountCheck');
  const [isOpen, setIsOpen] = useState(false);
  const check = offer.discountCheck;
  if (!check) return null;
  const close = () => setIsOpen(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        hitSlop={10}
        onPress={() => setIsOpen(true)}
        className="self-start rounded-chip bg-danger-soft px-1.5 py-0.5 active:opacity-70"
      >
        <Text className="text-xs font-medium text-danger">{t('label')}</Text>
      </Pressable>
      {isOpen ? (
        <Modal visible transparent animationType="slide" onRequestClose={close}>
          <View className="flex-1">
            <Pressable accessible={false} onPress={close} className="flex-1 bg-black/40" />
            <SafeAreaView edges={['bottom']} className="gap-4 rounded-t-card bg-background p-5">
              <Text className="text-lg font-semibold text-foreground">{t('label')}</Text>
              <Text className="text-base text-foreground">
                {t('why', { usual: formatDenars(check.usualPrice, locale), claimed: formatDenars(check.claimedPrice, locale) })}
              </Text>
              <ActionButton label={t('close')} onPress={close} />
            </SafeAreaView>
          </View>
        </Modal>
      ) : null}
    </>
  );
};
