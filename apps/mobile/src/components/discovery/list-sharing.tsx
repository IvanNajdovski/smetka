import { useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';

export const ListSharing = () => {
  const { locale } = useLocale();
  const t = useTranslations('Today');
  const { lists, currentListId, setShared } = useShoppingList();
  const list = lists.find((l) => l.id === currentListId);
  const [busy, setBusy] = useState(false);
  if (!list) return null;
  const token = list.shareToken;
  const change = async (enabled: boolean) => {
    setBusy(true);
    try {
      await setShared(list.id, enabled);
    } catch {
      Alert.alert(t('shareFailed'));
    } finally {
      setBusy(false);
    }
  };
  const explain = () =>
    Alert.alert(t('shareList'), t('shareText'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('shareCreate'), onPress: () => void change(true) },
    ]);
  return (
    <View className="gap-2">
      <ActionButton
        loading={busy}
        disabled={busy}
        variant="secondary"
        label={t(token ? 'shareLink' : 'shareList')}
        onPress={() => {
          if (!token) {
            explain();
            return;
          }
          const site = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://smetka.mk').replace(/\/$/, '');
          void Share.share({ message: `${site}/${locale}/list/shared/${encodeURIComponent(token)}` }).catch(() =>
            Alert.alert(t('shareFailed')),
          );
        }}
      />
      {token ? (
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          className="items-center py-2"
          onPress={() => void change(false)}
        >
          <Text className="font-medium text-danger">{t('shareStop')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};
