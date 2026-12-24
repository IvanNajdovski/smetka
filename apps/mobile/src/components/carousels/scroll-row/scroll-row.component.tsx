import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import { SCROLL_EDGE, SCROLL_STEP_SHARE } from './scroll-row.constants';
import type { IScrollRowProps } from './scroll-row.types';

// One line of items that moves sideways by swipe or its left and right
// buttons (apps/web's scroll-row): a button shows only at an end with more
// past it, over the page's background (floating over tall items instead)
export const ScrollRow = ({ children, label, hasFloatingButtons = false }: IScrollRowProps) => {
  const t = useTranslations('ScrollRow');
  const row = useRef<ScrollView>(null);
  const [offset, setOffset] = useState(0);
  const [width, setWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);

  const canLeft = offset > SCROLL_EDGE;
  const canRight = width > 0 && offset + width < contentWidth - SCROLL_EDGE;

  const scrollBy = (direction: 1 | -1) => {
    const end = Math.max(0, contentWidth - width);
    const x = Math.min(end, Math.max(0, offset + direction * width * SCROLL_STEP_SHARE));
    row.current?.scrollTo({ x, animated: true });
  };

  return (
    <View>
      <ScrollView
        ref={row}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={label}
        scrollEventThrottle={32}
        onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={setContentWidth}
        contentContainerClassName="gap-2"
      >
        {children}
      </ScrollView>
      {canLeft ? (
        <View pointerEvents="box-none" className={`absolute inset-y-0 left-0 justify-center ${hasFloatingButtons ? 'pl-1' : 'bg-background pr-2'}`}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('scrollLeft')}
            hitSlop={6}
            onPress={() => scrollBy(-1)}
            className="size-9 items-center justify-center rounded-control border border-line bg-surface active:opacity-70"
          >
            <AppIcon name={AppIconEnum.ChevronLeft} token="foreground" size={18} />
          </Pressable>
        </View>
      ) : null}
      {canRight ? (
        <View pointerEvents="box-none" className={`absolute inset-y-0 right-0 justify-center ${hasFloatingButtons ? 'pr-1' : 'bg-background pl-2'}`}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('scrollRight')}
            hitSlop={6}
            onPress={() => scrollBy(1)}
            className="size-9 items-center justify-center rounded-control border border-line bg-surface active:opacity-70"
          >
            <AppIcon name={AppIconEnum.ChevronRight} token="foreground" size={18} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};
