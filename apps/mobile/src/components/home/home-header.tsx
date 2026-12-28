import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppLogo } from '@/components/icons/app-logo/app-logo.component';
import { AppIconEnum as Icon } from '@/components/icons/app-icon/app-icon.types';
import { AccountButton } from '@/components/buttons/account-button/account-button.component';
import { ShopButton } from '@/components/buttons/shop-button/shop-button.component';

export function HomeHeader() {
  const t = useTranslations();
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <AppLogo height={28} />
          <Text accessibilityRole="header" className="font-brand text-xl text-foreground">
            {t('Common.brand')}
          </Text>
        </View>
        <View className="flex-row items-center gap-3 pl-3">
          <ShopButton />
          <AccountButton />
        </View>
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.navigate('/search')}
        className="flex-row items-center gap-3 rounded-card border border-line bg-surface px-4 py-3.5"
      >
        <AppIcon name={Icon.Search} size={21} token="slate" />
        <Text numberOfLines={1} className="flex-1 text-base text-slate">{t('Search.label')}</Text>
      </Pressable>
    </View>
  );
}
