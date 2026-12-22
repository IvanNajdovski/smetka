import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useEffect, useState } from 'react';
import { Modal, Alert, Pressable, ScrollView, View, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { finishTicks, listIcon, snapshot } from '@smetka/api-client';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { modesFor, useCombine } from './use-combine';
import type { TCombineKind } from './use-combine';

// how long "Trip finished · Undo" stays
const UNDO_MS = 8000;

export function Choice({ label, active, press }: { label: string; active?: boolean; press: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={press}
      className={
        active ? 'rounded-xl border border-teal bg-teal-soft p-3' : 'rounded-xl border border-line bg-surface p-3'
      }
    >
      <Text className="text-foreground">
        {active ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}
function Editor({ close, kind }: { close: () => void; kind: TCombineKind }) {
  const t = useTranslations('Organizer');
  const common = useTranslations('Common');
  const router = useRouter();
  const c = useCombine(t('shopping'), () => {
    close();
    router.navigate('/list');
  }, kind);
  const modes = modesFor(kind);
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        if (!c.busy) close();
      }}
    >
      <SafeAreaView className="flex-1 bg-background p-5">
        <View className="mb-4 flex-row items-center justify-between">
          <Text className="text-lg font-semibold text-foreground">
            {kind === 'shop' ? t('shopSeveral') : t('organize')}
          </Text>
          <Pressable onPress={close} disabled={c.busy}>
            <Text className="text-teal">{common('close')}</Text>
          </Pressable>
        </View>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-3 pb-6"
        >
          {modes.length > 1 && (
          <View className="flex-row flex-wrap gap-2">
            {modes.map((mode) => (
              <Choice key={mode} label={t(mode)} active={c.mode === mode} press={() => c.changeMode(mode)} />
            ))}
          </View>
          )}
          <Text className="font-semibold text-foreground">{t('source')}</Text>
          {c.available.map((l) => (
            <Choice
              key={l.id}
              label={listIcon(l) + ' ' + l.name + ' · ' + (c.split ? l.count : l.remaining)}
              active={c.ids.includes(l.id)}
              press={() => c.toggleSource(l.id)}
            />
          ))}
          {c.split && (
            <>
              <Text className="font-semibold text-foreground">{t('select')}</Text>
              {c.source?.items.map((i) => (
                <View key={i.id} className="flex-row items-center gap-2">
                  <View className="flex-1">
                    <Choice
                      label={i.name + ' × ' + i.qty}
                      active={c.selected.includes(i.id)}
                      press={() => c.toggleLine(i.id)}
                    />
                  </View>
                  <ProductActions details={i} goldProductId={i.id} name={i.name} />
                </View>
              ))}
              <Text className="font-semibold text-foreground">{t('destination')}</Text>
              <Choice label={t('newList')} active={!c.destination} press={() => c.setDestination(undefined)} />
              {c.destinations.map((l) => (
                <Choice
                  key={l.id}
                  label={listIcon(l) + ' ' + l.name}
                  active={c.destination === l.id}
                  press={() => c.setDestination(l.id)}
                />
              ))}
            </>
          )}
          {!c.destination && (
            <>
              <Text className="font-semibold text-foreground">{t('name')}</Text>
              <TextInput
                maxLength={60}
                className="rounded-xl border border-line bg-surface p-3 text-foreground"
                value={c.name}
                onChangeText={c.setName}
              />
            </>
          )}
          {!c.split && c.rows.length > 0 && (
            <>
              <Text className="font-semibold text-foreground">{t('quantities')}</Text>
              {c.rows.map((r) => (
                <View key={r.id} className="flex-row items-center gap-3">
                  <Text className="flex-1 text-foreground">{r.name}</Text>
                  <ProductActions details={r} goldProductId={r.id} name={r.name} />
                  <TextInput
                    accessibilityLabel={r.name}
                    keyboardType="number-pad"
                    className="w-16 rounded-xl border border-line bg-surface p-3 text-foreground"
                    value={String((c.quantities[r.id] ?? r.qty) || '')}
                    onChangeText={(s) => c.quantity(r.id, Number(s.replace(/\D/g, '')))}
                  />
                </View>
              ))}
            </>
          )}
          {c.mode === 'trip' && <Text className="text-slate">{t('hint')}</Text>}
          {c.mode === 'merge' && (
            <Choice label={t('archive')} active={c.archive} press={() => c.setArchive(!c.archive)} />
          )}
        </ScrollView>
        {(c.failed || (c.invalid && !!c.rows.length && !!c.name.trim())) && (
          <Text className="text-danger">{t('error')}</Text>
        )}
        <ActionButton
          label={c.mode === 'trip' ? t('shopGo', { count: c.rows.length }) : t(c.mode) + ' · ' + c.rows.length}
          disabled={c.disabled}
          loading={c.busy}
          onPress={() => void c.save()}
        />
      </SafeAreaView>
    </Modal>
  );
}
// kind 'shop': "Shop several lists" (pick lists, check the summed lines,
// go), plus the running trip's Finish; 'manage': merge, copy or move
export function Combine({ kind = 'shop' }: { kind?: TCombineKind }) {
  const { lists, currentListId, organize } = useShoppingList();
  const current = lists.find((l) => l.id === currentListId);
  const [open, setOpen] = useState(false);
  const t = useTranslations('Organizer');
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<{ ticked: Record<string, string[]>; timer: ReturnType<typeof setTimeout> }>();
  useEffect(() => () => clearTimeout(undo?.timer), [undo]);
  // Finish shopping without a dialog (docs/shopping-flow.md section 5)
  const finish = async () => {
    if (!current) return;
    const ticked = finishTicks(current, lists);
    setBusy(true);
    try {
      await organize({ mode: 'finish', sources: [snapshot(current)] });
      setUndo({ ticked, timer: setTimeout(() => setUndo(undefined), UNDO_MS) });
    } catch {
      Alert.alert(t('error'));
    } finally {
      setBusy(false);
    }
  };
  const reopen = async () => {
    if (!current || !undo) return;
    clearTimeout(undo.timer);
    setBusy(true);
    try {
      await organize({ mode: 'reopen', sources: [snapshot(current)], ticked: undo.ticked });
      setUndo(undefined);
    } catch {
      Alert.alert(t('error'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {kind === 'shop' && current?.tripSources && (
        <>
          <Text className="text-slate">{current.tripSources.map((s) => s.name).join(' + ')}</Text>
          {undo ? (
            // the finish is written; Undo reopens the trip and unticks what it ticked
            <View className="flex-row items-center justify-between gap-3 rounded-xl bg-teal-soft p-3">
              <Text className="flex-1 font-medium text-foreground">{t('finished')}</Text>
              <Pressable accessibilityRole="button" onPress={() => void reopen()} disabled={busy} hitSlop={8}>
                <Text className="font-semibold text-teal">{t('undo')}</Text>
              </Pressable>
            </View>
          ) : !current.archived ? (
            <>
              <ActionButton label={t('finishShopping')} disabled={busy} onPress={() => void finish()} />
              <Text className="text-sm text-slate">
                {t('finishStays', { count: current.items.filter((i) => !i.checked).length })}
              </Text>
            </>
          ) : null}
        </>
      )}
      <Pressable className="py-2" onPress={() => setOpen(true)}>
        <Text className="font-semibold text-teal">{kind === 'shop' ? t('shopSeveral') : `⇄ ${t('organize')}`}</Text>
      </Pressable>
      {open && <Editor kind={kind} close={() => setOpen(false)} />}
    </>
  );
}
