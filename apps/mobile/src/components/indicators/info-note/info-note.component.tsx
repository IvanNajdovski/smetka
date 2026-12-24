import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';

import type { IInfoNoteProps } from './info-note.types';

// A longer explanation behind an (i), open on a tap
export const InfoNote = ({ label, text }: IInfoNoteProps) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <View className="gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        hitSlop={10}
        onPress={() => setIsOpen((open) => !open)}
        className="flex-row items-center gap-1.5 self-start active:opacity-70"
      >
        <AppIcon name={AppIconEnum.Info} token="slate" size={18} />
        <Text className="text-xs text-slate">{label}</Text>
      </Pressable>
      {isOpen ? <Text className="text-xs text-slate">{text}</Text> : null}
    </View>
  );
};
