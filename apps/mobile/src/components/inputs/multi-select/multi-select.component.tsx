import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import type { IMultiSelectProps } from './multi-select.types';

// Several picks out of a long list in one field (apps/web's inputs/multi-select):
// the field names the first pick and how many more, or `allLabel` while none
// is picked; tapping it opens the options as a sheet, each a checkbox, with
// "all" on top. Changes apply as they're made.
export const MultiSelect = ({ label, options, value, onChange, allLabel }: IMultiSelectProps) => {
  const common = useTranslations('Common');
  const [isOpen, setIsOpen] = useState(false);

  const picked = options.filter((o) => value.includes(o.id));
  const first = picked[0]?.label;
  const summary = !first ? allLabel : picked.length > 1 ? `${first} +${picked.length - 1}` : first;

  const toggle = (id: string) => {
    const next = value.includes(id) ? value.filter((v) => v !== id) : [...value, id];
    // every option picked is the same as all
    onChange(next.length >= options.length ? [] : next);
  };

  const row = (key: string, text: string, isOn: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isOn }}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 border-b border-line py-2"
    >
      <View
        className={`h-6 w-6 items-center justify-center rounded-control border ${isOn ? 'border-teal bg-teal-soft' : 'border-ink-2'}`}
      >
        {isOn ? <Text className="text-xs text-teal">✓</Text> : null}
      </View>
      <Text className="flex-1 text-base text-foreground">{text}</Text>
    </Pressable>
  );

  return (
    <View className="gap-1">
      <Text className="font-semibold text-foreground">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${summary}`}
        onPress={() => setIsOpen(true)}
        className="min-h-12 flex-row items-center gap-2 rounded-control border border-line bg-surface px-3"
      >
        <Text numberOfLines={1} className="flex-1 text-base text-foreground">
          {summary}
        </Text>
        <Text className="text-slate">▾</Text>
      </Pressable>
      {isOpen ? (
        <Modal transparent visible animationType="slide" onRequestClose={() => setIsOpen(false)}>
          <Pressable accessible={false} onPress={() => setIsOpen(false)} className="flex-1 bg-black/40" />
          <SafeAreaView edges={['bottom']} className="max-h-[75%] rounded-t-card bg-background">
            <View className="flex-row items-center justify-between border-b border-line px-5 py-4">
              <Text className="text-lg font-semibold text-foreground">{label}</Text>
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setIsOpen(false)}>
                <Text className="font-semibold text-teal">{common('close')}</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerClassName="px-5 pb-4">
              {row('all', allLabel, value.length === 0, () => onChange([]))}
              {options.map((o) => row(o.id, o.label, value.includes(o.id), () => toggle(o.id)))}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      ) : null}
    </View>
  );
};
