import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import { SHOP_MENU_CLOSE_MS } from './shop-menu.constants';
import type { IShopMenuProps } from './shop-menu.types';

// Shopping's three-dot menu, on every step (apps/web's shop-menu): Save as
// list, and Cancel (which asks first), in a sheet from the bottom
export const ShopMenu = ({ isBusy, onSaveAsList, onCancel }: IShopMenuProps) => {
  const t = useTranslations('Shop');
  const common = useTranslations('Common');
  const [isOpen, setIsOpen] = useState(false);

  const pick = (action: () => void) => {
    setIsOpen(false);
    setTimeout(action, SHOP_MENU_CLOSE_MS);
  };

  if (!onSaveAsList && !onCancel) return null;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('menu')}
        accessibilityState={{ expanded: isOpen, disabled: isBusy }}
        disabled={isBusy}
        hitSlop={6}
        onPress={() => setIsOpen(true)}
        className="size-10 items-center justify-center active:opacity-60"
      >
        <AppIcon name={AppIconEnum.More} token="foreground" size={22} />
      </Pressable>
      {isOpen ? (
        <Modal transparent animationType="fade" visible onRequestClose={() => setIsOpen(false)}>
          <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <Pressable accessible={false} className="flex-1" onPress={() => setIsOpen(false)} />
            <SafeAreaView edges={['bottom']} className="gap-2 rounded-t-card bg-surface p-5">
              <View className="flex-row items-center justify-end">
                <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setIsOpen(false)}>
                  <Text className="text-teal">{common('close')}</Text>
                </Pressable>
              </View>
              {onSaveAsList ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => pick(onSaveAsList)}
                  className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3 active:opacity-70"
                >
                  <AppIcon name={AppIconEnum.List} token="teal" size={20} />
                  <Text className="shrink text-sm font-medium text-foreground">{t('saveAsList')}</Text>
                </Pressable>
              ) : null}
              {onCancel ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => pick(onCancel)}
                  className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3 active:opacity-70"
                >
                  <AppIcon name={AppIconEnum.Close} token="slate" size={20} />
                  <Text className="shrink text-sm font-medium text-danger">{t('cancelTrip')}</Text>
                </Pressable>
              ) : null}
            </SafeAreaView>
          </View>
        </Modal>
      ) : null}
    </>
  );
};
