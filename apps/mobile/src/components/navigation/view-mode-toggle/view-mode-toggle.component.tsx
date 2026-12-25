import { Pressable, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import { PRODUCT_VIEW_MODES, ProductViewModeEnum } from './view-mode-toggle.constants';
import type { IViewModeToggleProps } from './view-mode-toggle.types';

// "By category | All" as two icon buttons, the same switch as apps/web's
export const ViewModeToggle = ({ value, onChange }: IViewModeToggleProps) => {
  const t = useTranslations('ViewModeToggle');

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('label')} className="flex-row rounded-control border border-line bg-surface p-0.5">
      {PRODUCT_VIEW_MODES.map((mode) => {
        const isCategories = mode === ProductViewModeEnum.Categories;
        const isOn = value === mode;
        return (
          <Pressable
            key={mode}
            accessibilityRole="radio"
            accessibilityLabel={isCategories ? t('byCategory') : t('all')}
            accessibilityState={{ checked: isOn }}
            hitSlop={4}
            onPress={() => onChange(mode)}
            className={`size-9 items-center justify-center rounded-control ${isOn ? 'bg-teal' : 'active:opacity-70'}`}
          >
            <AppIcon name={isCategories ? AppIconEnum.QueueList : AppIconEnum.Squares} token={isOn ? 'paper' : 'foreground'} size={18} />
          </Pressable>
        );
      })}
    </View>
  );
};
