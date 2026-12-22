import { ShopPreferenceEnum, type IShopPrefs } from '@smetka/shared-types';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { Choice } from '@/components/lists/list-book/combine';
import { LocationResultEnum, LocationServices } from '@/utils/services/location.services';

const KM = [1, 3, 5, 10] as const;
const PREFERENCES = [
  { value: ShopPreferenceEnum.Balanced, label: 'prefBalanced', hint: 'prefBalancedHint' },
  { value: ShopPreferenceEnum.Cheapest, label: 'prefCheapest', hint: 'prefCheapestHint' },
  { value: ShopPreferenceEnum.Closest, label: 'prefClosest', hint: 'prefClosestHint' },
] as const;

interface IProps {
  prefs: IShopPrefs;
  /** the list's budget, when the list can hold one */
  budget?: number | null;
  onApply: (prefs: IShopPrefs, budget: number | null) => void;
  onClose: () => void;
}

// Where and how the shopper shops, as one bottom sheet (docs/shopping-flow.md,
// section 3): location (here or a town), distance, markets, shopping
// preference and the list's budget. A draft until Apply; closing drops it.
export const ShopPrefsSheet = ({ prefs, budget, onApply, onClose }: IProps) => {
  const t = useTranslations('ShopPrefs');
  const [draft, setDraft] = useState<IShopPrefs>(prefs);
  const [budgetText, setBudgetText] = useState(budget ? String(budget) : '');
  const [locating, setLocating] = useState<'idle' | 'locating' | 'unavailable'>('idle');
  const towns = useShopTownsQuery(true);
  const directory = useChainDirectoryQuery();
  const chains = (directory.data?.chains ?? []).map((c) => c.chain);
  const excluded = new Set(draft.excludedChainIds ?? []);
  const place = draft.place;
  const nearby = !!place && 'lat' in place;

  const locate = async () => {
    setLocating('locating');
    const result = await LocationServices.getCurrentPosition();
    if (result.status === LocationResultEnum.Ok) {
      setLocating('idle');
      setDraft((d) => ({ ...d, place: { lat: result.lat, lng: result.lng, label: 'gps' } }));
    } else setLocating('unavailable');
  };
  const toggleChain = (id: string) => {
    const next = new Set(excluded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    if (chains.length > 0 && next.size >= chains.length) return;
    setDraft((d) => ({ ...d, excludedChainIds: [...next] }));
  };
  const apply = () => {
    const value = Number(budgetText);
    onApply(draft, budgetText.trim() && value > 0 ? Math.round(value) : null);
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('sheetCancel')} onPress={onClose} className="flex-1 bg-black/40" />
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
            {locating === 'unavailable' ? <Text className="text-sm text-amber">{t('sheetNoLocation')}</Text> : null}
            <Text className="text-sm text-slate">{t('sheetTown')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {(towns.data ?? []).map((town) => (
                <Choice
                  key={town.town}
                  label={town.town}
                  active={!!place && 'town' in place && place.town === town.town}
                  press={() => setDraft((d) => ({ ...d, place: { town: town.town } }))}
                />
              ))}
            </ScrollView>
          </View>

          {nearby ? (
            <View className="gap-2">
              <Text className="font-semibold text-foreground">{t('sheetDistance')}</Text>
              <View className="flex-row flex-wrap gap-2">
                <Choice label={t('sheetAny')} active={draft.maxKm === undefined} press={() => setDraft((d) => ({ ...d, maxKm: undefined }))} />
                {KM.map((km) => (
                  <Choice key={km} label={`${km} km`} active={draft.maxKm === km} press={() => setDraft((d) => ({ ...d, maxKm: km }))} />
                ))}
              </View>
            </View>
          ) : null}

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text className="font-semibold text-foreground">{t('sheetMarkets')}</Text>
              {excluded.size > 0 ? (
                <Pressable onPress={() => setDraft((d) => ({ ...d, excludedChainIds: [] }))}>
                  <Text className="font-medium text-teal">{t('sheetAllMarkets')}</Text>
                </Pressable>
              ) : null}
            </View>
            <View className="flex-row flex-wrap gap-2">
              {chains.map((chain) => (
                <Choice key={chain.id} label={chain.name} active={!excluded.has(chain.id)} press={() => toggleChain(chain.id)} />
              ))}
            </View>
          </View>

          <View className="gap-2">
            <Text className="font-semibold text-foreground">{t('sheetPreference')}</Text>
            {PREFERENCES.map((p) => {
              const on = (draft.preference ?? ShopPreferenceEnum.Balanced) === p.value;
              return (
                <Pressable
                  key={p.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setDraft((d) => ({ ...d, preference: p.value }))}
                  className={`gap-0.5 rounded-xl border p-3 ${on ? 'border-teal bg-teal-soft' : 'border-line'}`}
                >
                  <Text className="font-semibold text-foreground">{t(p.label)}</Text>
                  <Text className="text-xs text-slate">{t(p.hint)}</Text>
                </Pressable>
              );
            })}
          </View>

          {budget !== undefined ? (
            <View className="gap-1">
              <Text className="font-semibold text-foreground">{t('sheetBudget')}</Text>
              <TextInput
                accessibilityLabel={t('sheetBudget')}
                keyboardType="number-pad"
                placeholder="—"
                maxLength={7}
                value={budgetText}
                onChangeText={(text) => setBudgetText(text.replace(/[^0-9]/g, ''))}
                className="w-32 rounded-xl border border-line p-3 text-foreground"
              />
              <Text className="text-xs text-slate">{t('sheetBudgetHint')}</Text>
            </View>
          ) : null}
        </ScrollView>
        <View className="flex-row gap-3 border-t border-line p-4">
          <View className="flex-1">
            <ActionButton label={t('sheetCancel')} variant="secondary" onPress={onClose} />
          </View>
          <View className="flex-1">
            <ActionButton label={t('sheetApply')} onPress={apply} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
};
