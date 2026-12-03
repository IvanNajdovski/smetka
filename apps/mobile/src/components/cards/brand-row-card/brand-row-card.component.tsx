import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { BrandLogo } from '@/components/indicators/brand-logo/brand-logo.component';
import { useLocale } from '@/context/locale/useLocale.hook';
import { localName } from '@/utils/helpers/locale-name.helpers';

import type { IBrandRowCardProps } from './brand-row-card.types';

// One brand in the directory: logo, name, maker, how many products and chains
export const BrandRowCard = ({ brand }: IBrandRowCardProps) => {
  const { locale } = useLocale();
  const t = useTranslations();

  const maker = brand.manufacturer ? localName(locale, { mk: brand.manufacturer.name, en: brand.manufacturer.nameEn }) : undefined;

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/brands/[id]', params: { id: brand.id } })}
      className="flex-row items-center gap-3 border-b border-line py-3 active:bg-surface"
    >
      <BrandLogo brand={brand} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-medium text-foreground">{localName(locale, { mk: brand.name, en: brand.nameEn })}</Text>
        {maker ? <Text className="text-xs text-slate">{maker}</Text> : null}
        <Text className="text-xs text-slate">
          {t('BrandPage.productCount', { count: brand.productCount })} · {t('BrandPage.statChains')}: {brand.chainCount}
        </Text>
      </View>
      <Text className="text-xl text-slate">›</Text>
    </Pressable>
  );
};
