import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppLogo } from '@/components/icons/app-logo/app-logo.component';
import { AppIconEnum as Icon } from '@/components/icons/app-icon/app-icon.types';
import { AccountButton } from '@/components/buttons/account-button/account-button.component';
import { MapButton } from '@/components/buttons/map-button/map-button.component';
import { ShopButton } from '@/components/buttons/shop-button/shop-button.component';

interface Props {
  town?: string;
  /** the map was tapped, still finding where the shopper is */
  isMapLoading: boolean;
  onMap: () => void;
}

export function HomeHeader({ town, isMapLoading, onMap }: Props) {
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
        <View className="shrink flex-row items-center gap-3 pl-3">
          <Pressable
            className="shrink flex-row items-center gap-1"
            hitSlop={10}
            accessibilityRole="link"
            onPress={() => router.push('/town')}
          >
            <AppIcon name={Icon.Pin} token="teal" size={16} />
            <Text numberOfLines={1} className="shrink text-sm font-medium text-teal">
              {town || t('Dashboard.pick')}
            </Text>
            <AppIcon name={Icon.ChevronDown} token="teal" size={14} />
          </Pressable>
          <ShopButton />
          <AccountButton />
        </View>
      </View>
      <View className="flex-row items-center rounded-card border border-line bg-surface">
        <Pressable
          accessibilityRole="link"
          onPress={() => router.navigate('/search')}
          className="flex-1 flex-row items-center gap-3 px-4 py-3.5"
        >
          <AppIcon name={Icon.Search} size={21} token="slate" />
          <Text numberOfLines={1} className="flex-1 text-base text-slate">{t('Search.label')}</Text>
        </Pressable>
        <MapButton isLoading={isMapLoading} onPress={onMap} />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('Today.barcode')}
          onPress={() => router.push('/scan')}
          className="px-4 py-3 active:opacity-60"
        >
          <AppIcon name={Icon.Camera} size={24} token="teal" />
        </Pressable>
      </View>
    </View>
  );
}
