import { ShopPreferenceEnum, type IShopPrefs } from '@smetka/shared-types';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { MultiSelect } from '@/components/inputs/multi-select/multi-select.component';
import { Choice } from '@/components/lists/list-book/combine';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';

import { SHOP_PREFS_KM, SHOP_PREFS_PREFERENCES } from './shop-prefs-sheet.constants';
import type { IShopPrefsSheetProps } from './shop-prefs-sheet.types';

// Where and how the shopper shops, as one bottom sheet (docs/shopping-flow.md,
// section 3; apps/web's shop-prefs-sheet): location, distance, markets,
// shopping preference and, from Shopping, the trip's budget. Every change is
// saved at once; Done closes. The app has no pin map, so a town list shows
// only when the location can't be had.
export const ShopPrefsSheet = ({ prefs, onChange, budget, onBudget, onClose }: IShopPrefsSheetProps) => {
  const t = useTranslations('ShopPrefs');
  const directory = useChainDirectoryQuery();
  const [draft, setDraft] = useState<IShopPrefs>(prefs);
  const [budgetText, setBudgetText] = useState(budget ? String(budget) : '');
  const [locating, setLocating] = useState<'idle' | 'locating' | 'unavailable'>('idle');
  const place = draft.place;
  const isTown = !!place && 'town' in place;
  const towns = useShopTownsQuery(locating === 'unavailable' || isTown);

  const chains = (directory.data?.chains ?? []).map((c) => c.chain);
  const excluded = new Set(draft.excludedChainIds ?? []);
  // the multiselect holds the markets picked; none picked = all
  const included = excluded.size ? chains.filter((c) => !excluded.has(c.id)).map((c) => c.id) : [];
  const nearby = !!place && 'lat' in place;

  const change = (next: IShopPrefs) => {
    setDraft(next);
    onChange(next);
  };
  const locate = async () => {
    setLocating('locating');
    const result = await LocationServices.getCurrentPosition();
    if (result.status === LocationResultEnum.Ok) {
      setLocating('idle');
      change({ ...draft, place: { lat: result.lat, lng: result.lng, label: 'gps' } });
    } else setLocating('unavailable');
  };
  const pickMarkets = (ids: string[]) =>
    change({ ...draft, excludedChainIds: ids.length ? chains.filter((c) => !ids.includes(c.id)).map((c) => c.id) : [] });
  const changeBudget = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '');
    const value = Number(digits);
    setBudgetText(digits);
    onBudget?.(digits && value > 0 ? value : null);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('sheetDone')} onPress={onClose} className="flex-1 bg-black/40" />
      <SafeAreaView edges={['bottom']} className="max-h-[85%] rounded-t-3xl bg-background">
        <Text className="border-b border-line px-5 py-4 text-lg font-semibold text-foreground">{t('sheetTitle')}</Text>
        <ScrollView contentContainerClassName="gap-5 p-5" keyboardShouldPersistTaps="handled">
          <View className="gap-2">
            <Text className="font-semibold text-foreground">{t('sheetPlace')}</Text>
            <Choice
              label={locating === 'locating' ? t('sheetLocating') : t('sheetMyLocation')}
              active={nearby}
              press={() => void locate()}
            />
            {locating === 'unavailable' || isTown ? (
              <>
                {locating === 'unavailable' ? <Text className="text-sm text-amber">{t('sheetNoLocation')}</Text> : null}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
                  {(towns.data ?? []).map((town) => (
                    <Choice
                      key={town.town}
                      label={town.town}
                      active={isTown && 'town' in place && place.town === town.town}
                      press={() => change({ ...draft, place: { town: town.town } })}
                    />
                  ))}
                </ScrollView>
              </>
            ) : null}
          </View>

          {nearby ? (
            <View className="gap-2">
              <Text className="font-semibold text-foreground">{t('sheetDistance')}</Text>
              <View className="flex-row flex-wrap gap-2">
                <Choice
                  label={t('sheetAny')}
                  active={draft.maxKm === undefined}
                  press={() => change({ ...draft, maxKm: undefined })}
                />
                {SHOP_PREFS_KM.map((km) => (
                  <Choice
                    key={km}
                    label={`${km} km`}
                    active={draft.maxKm === km}
                    press={() => change({ ...draft, maxKm: km })}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <MultiSelect
            label={t('sheetMarkets')}
            allLabel={t('sheetAllMarkets')}
            options={chains.map((c) => ({ id: c.id, label: c.name }))}
            value={included}
            onChange={pickMarkets}
          />

          <View className="gap-2">
            <Text className="font-semibold text-foreground">{t('sheetPreference')}</Text>
            {SHOP_PREFS_PREFERENCES.map((p) => {
              const on = (draft.preference ?? ShopPreferenceEnum.Balanced) === p.value;
              return (
                <Pressable
                  key={p.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => change({ ...draft, preference: p.value })}
                  className={`gap-0.5 rounded-xl border p-3 ${on ? 'border-teal bg-teal-soft' : 'border-line'}`}
                >
                  <Text className="font-semibold text-foreground">{t(p.label)}</Text>
                  <Text className="text-xs text-slate">{t(p.hint)}</Text>
                </Pressable>
              );
            })}
          </View>

          {onBudget ? (
            <View className="gap-1">
              <Text className="font-semibold text-foreground">{t('sheetBudget')}</Text>
              <TextInput
                accessibilityLabel={t('sheetBudget')}
                keyboardType="number-pad"
                maxLength={7}
                value={budgetText}
                onChangeText={changeBudget}
                className="w-full rounded-control border border-line bg-surface p-3 text-foreground"
              />
              <Text className="text-xs text-slate">{t('sheetBudgetHint')}</Text>
            </View>
          ) : null}
        </ScrollView>
        <View className="border-t border-line p-4">
          <ActionButton label={t('sheetDone')} onPress={onClose} />
        </View>
      </SafeAreaView>
    </Modal>
  );
};
