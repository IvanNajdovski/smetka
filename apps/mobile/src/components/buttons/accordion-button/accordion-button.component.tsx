import { Pressable, Text } from 'react-native';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IAccordionButtonProps } from './accordion-button.types';

// The heading of a part that folds away; the caller renders the part
export const AccordionButton = ({ label, detail, isOpen, onToggle }: IAccordionButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ expanded: isOpen }}
    onPress={onToggle}
    className="min-h-12 flex-1 flex-row items-center gap-2 active:opacity-70"
  >
    <Text className="flex-1 text-base font-semibold text-foreground">{label}</Text>
    {detail ? <Text className="text-sm text-slate">{detail}</Text> : null}
    <AppIcon name={isOpen ? AppIconEnum.ChevronDown : AppIconEnum.ChevronRight} token="slate" size={20} />
  </Pressable>
);
