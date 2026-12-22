import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppLogo } from '@/components/icons/app-logo/app-logo.component';
import { AppIconEnum as Icon } from '@/components/icons/app-icon/app-icon.types';
import { ShopButton } from '@/components/buttons/shop-button/shop-button.component';
import { useAuth } from '@/context/auth/useAuth.hook';

export function HomeHeader({ town }: { town?: string }) {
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
        <View className="shrink flex-row items-center gap-4 pl-4">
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
        </View>
      </View>
      <View className="flex-row items-center rounded-card border border-line bg-surface">
        <Pressable
          accessibilityRole="link"
          onPress={() => router.navigate('/search')}
          className="flex-1 flex-row items-center gap-3 px-4 py-3.5"
        >
          <AppIcon name={Icon.Search} size={21} token="slate" />
          <Text className="flex-1 text-base text-slate">{t('Search.label')}</Text>
        </Pressable>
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

export function Shortcuts({ onMap }: { onMap: () => void }) {
  const t = useTranslations();
  const { isAuthenticated } = useAuth();
  const actions = [
    { icon: Icon.Tag, label: t('Dashboard.deals'), go: () => router.push('/deals') },
    { icon: Icon.Map, label: t('Dashboard.map'), go: onMap },
    {
      icon: Icon.Heart,
      label: t('Dashboard.favourites'),
      go: () => router.push(isAuthenticated ? '/followed' : '/login'),
    },
    { icon: Icon.Store, label: t('Browse.chains'), go: () => router.push('/chains') },
  ];
  return (
    <View className="flex-row">
      {actions.map((a) => (
        <Pressable
          key={a.icon}
          accessibilityRole="button"
          onPress={a.go}
          className="flex-1 items-center gap-1.5 active:opacity-60"
        >
          <View className="h-12 w-12 items-center justify-center rounded-card border border-line bg-surface">
            <AppIcon name={a.icon} size={24} token="teal" />
          </View>
          <Text className="text-center text-xs font-medium text-foreground">{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
