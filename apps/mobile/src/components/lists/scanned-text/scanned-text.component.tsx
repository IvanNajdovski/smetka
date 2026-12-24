import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IScannedTextProps } from './scanned-text.types';

// What was read off the photo, folded away: most people never need it
export const ScannedText = ({ lines }: IScannedTextProps) => {
  const t = useTranslations('Capture');

  const [isOpen, setIsOpen] = useState(false);

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setIsOpen((open) => !open)}
        className="min-h-11 flex-row items-center justify-between gap-3 active:opacity-70"
      >
        <Text className="text-sm text-slate">{t('scannedText', { count: lines.length })}</Text>
        <AppIcon name={isOpen ? AppIconEnum.ChevronDown : AppIconEnum.ChevronRight} token="slate" size={18} />
      </Pressable>
      {isOpen ? (
        <View className="rounded-card border border-line px-4 py-3">
          {lines.map((line, index) => (
            <Text key={index} className="py-0.5 text-sm text-foreground">
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
};
