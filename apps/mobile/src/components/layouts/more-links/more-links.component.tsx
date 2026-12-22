import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { NearbyMap } from '@/components/home/nearby-map';
import { useNearbyStores } from '@/components/home/use-nearby-stores';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useAuth } from '@/context/auth/useAuth.hook';

// More's first block: Deals, Map, Favourites and Chains
export const MoreLinks = () => {
  const t = useTranslations();
  const { isAuthenticated } = useAuth();
  const nearby = useNearbyStores();
  const [isMapOpen, setIsMapOpen] = useState(false);
  const links = [
    { icon: AppIconEnum.Tag, label: t('Dashboard.deals'), go: () => router.push('/deals') },
    { icon: AppIconEnum.Map, label: t('Dashboard.map'), go: () => setIsMapOpen(true) },
    {
      icon: AppIconEnum.Heart,
      label: t('Dashboard.favourites'),
      go: () => router.push(isAuthenticated ? '/followed' : '/login'),
    },
    { icon: AppIconEnum.Store, label: t('Browse.chains'), go: () => router.push('/chains') },
  ];

  return (
    <View className="overflow-hidden rounded-card border border-line bg-surface">
      {links.map((link, index) => (
        <Pressable
          key={link.icon}
          accessibilityRole="button"
          onPress={link.go}
          className={`flex-row items-center gap-3 px-4 py-4 active:bg-background ${index > 0 ? 'border-t border-line' : ''}`}
        >
          <AppIcon name={link.icon} token="teal" size={22} />
          <Text className="flex-1 text-base font-medium text-foreground">{link.label}</Text>
          <Text className="text-base text-slate">›</Text>
        </Pressable>
      ))}
      <NearbyMap nearby={nearby} map={isMapOpen ? {} : undefined} onClose={() => setIsMapOpen(false)} />
    </View>
  );
};
