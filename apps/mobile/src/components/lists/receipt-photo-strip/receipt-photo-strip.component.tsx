import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import { PHOTO_COLUMNS } from './receipt-photo-strip.constants';
import type { IReceiptPhotoStripProps } from './receipt-photo-strip.types';

// The photos of one receipt in one row of three, numbered from the top of
// the receipt down; past three, arrows at both ends move it by one photo
export const ReceiptPhotoStrip = ({ uris, activeIndex, onOpen }: IReceiptPhotoStripProps) => {
  const t = useTranslations('Capture');
  const lastStart = Math.max(0, uris.length - PHOTO_COLUMNS);

  const [start, setStart] = useState(lastStart);
  const [shownCount, setShownCount] = useState(uris.length);

  // a photo just added is always in view
  if (uris.length !== shownCount) {
    setShownCount(uris.length);
    setStart(uris.length > shownCount ? lastStart : Math.min(start, lastStart));
  }

  const arrow = (direction: 1 | -1) => {
    const isDisabled = direction === 1 ? start >= lastStart : start === 0;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(direction === 1 ? 'laterPhotos' : 'earlierPhotos')}
        accessibilityState={{ disabled: isDisabled }}
        disabled={isDisabled}
        hitSlop={8}
        onPress={() => setStart(start + direction)}
        className={`h-24 w-9 items-center justify-center rounded-control border border-line bg-surface ${isDisabled ? 'opacity-40' : 'active:opacity-70'}`}
      >
        <AppIcon name={direction === 1 ? AppIconEnum.ChevronRight : AppIconEnum.ChevronLeft} token="foreground" size={20} />
      </Pressable>
    );
  };

  return (
    <View className="flex-row items-center gap-2">
      {lastStart > 0 ? arrow(-1) : null}
      {Array.from({ length: PHOTO_COLUMNS }, (_, column) => {
        const index = start + column;
        const uri = uris[index];
        // an empty column keeps the photos a third wide
        if (!uri) return <View key={`empty-${column}`} className="flex-1" />;
        return (
          <Pressable
            key={uri}
            accessibilityRole="button"
            accessibilityLabel={t('openPhoto', { number: index + 1 })}
            onPress={() => onOpen(index)}
            className={`h-24 flex-1 overflow-hidden rounded-control border-2 active:opacity-70 ${index === activeIndex ? 'border-teal' : 'border-line'}`}
          >
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" />
            <View className="absolute bottom-1 left-1 rounded-control bg-surface px-1.5">
              <Text className="text-xs font-semibold text-foreground">{index + 1}</Text>
            </View>
          </Pressable>
        );
      })}
      {lastStart > 0 ? arrow(1) : null}
    </View>
  );
};
