import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { formatWeight, gramsToQty, WEIGHT_PRESETS } from '@smetka/api-client';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { useLocale } from '@/context/locale/useLocale.hook';

import type { IWeightModalProps } from './weight-modal.types';

// How much of a product sold by weight (apps/web's weight-picker): quick
// picks, or the exact grams
export const WeightModal = ({ qty, name, onChange, onClose }: IWeightModalProps) => {
  const t = useTranslations('List');
  const { locale } = useLocale();
  const [grams, setGrams] = useState('');
  const typed = gramsToQty(grams);

  const pick = (value: number) => {
    onChange(value);
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <Pressable accessible={false} onPress={onClose} className="flex-1 bg-black/40" />
        <SafeAreaView edges={['bottom']} className="gap-4 rounded-t-card bg-background p-5">
          <Text numberOfLines={2} className="text-lg font-semibold text-foreground">
            {name}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {WEIGHT_PRESETS.map((preset) => (
              <Pressable
                key={preset}
                accessibilityRole="button"
                accessibilityState={{ selected: preset === qty }}
                onPress={() => pick(preset)}
                className={`min-h-11 justify-center rounded-chip border px-4 ${
                  preset === qty ? 'border-teal bg-teal-soft' : 'border-line bg-surface'
                }`}
              >
                <Text className={`text-base font-medium ${preset === qty ? 'text-teal' : 'text-foreground'}`}>
                  {formatWeight(preset, locale)}
                </Text>
              </Pressable>
            ))}
          </View>
          <FormField
            label={t('weightExact')}
            value={grams}
            placeholder={String(Math.round(qty * 1000))}
            keyboardType="number-pad"
            maxLength={5}
            onChange={(v) => setGrams(v.replace(/\D/g, ''))}
          />
          <ActionButton
            label={t('weightSet')}
            disabled={typed === undefined}
            onPress={() => {
              if (typed !== undefined) pick(typed);
            }}
          />
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
};
