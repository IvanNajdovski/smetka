import { Choice } from '@/components/lists/list-book/combine';
import { templates, icons, accents, listIcon, listAccent } from '@smetka/api-client';
import { TextInput, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { FormField } from '@/components/inputs/form-field/form-field.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import type { IShoppingListsModalProps } from './shopping-lists-modal.types';

export const ShoppingListsModal = ({ isOpen, onClose, startNew }: IShoppingListsModalProps) => {
  const { lists, currentListId, switchList, createList, renameList, deleteList } = useShoppingList();
  const { data } = useChainDirectoryQuery();
  const t = useTranslations();
  const current = lists.find((l) => l.id === currentListId);
  const [mode, setMode] = useState<'browse' | 'create' | 'edit'>(startNew ? 'create' : 'browse');
  const [name, setName] = useState(t('ListBook.weekly'));
  const o = useTranslations('Organizer');
  const [icon, setIcon] = useState('🛒');
  const [accent, setAccent] = useState(accents[0]);
  const [budget, setBudget] = useState('');
  const [pinned, setPinned] = useState(false);
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState('');
  const filters = ['all', 'active', 'pinned', 'shopping', 'history', 'archived'] as const;
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [example, setExample] = useState<(typeof templates)[number][1]>();
  const [expanded, setExpanded] = useState(false);
  const [appearance, setAppearance] = useState(false);
  const [customName, setCustomName] = useState(false);
  const [market, setMarket] = useState<string | null>(null);
  const [fromFavourites, setFromFavourites] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const editing = mode === 'edit';
  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(false);
    const prefs = {
      icon: icon.trim() || '🛒',
      accent,
      budget: Number(budget) || null,
      pinned,
      archived,
      forKids: false,
      preferredChainId: market,
    };
    try {
      if (editing) await renameList(trimmed, prefs);
      else await createList(trimmed, fromFavourites, prefs);
      onClose();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={isOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-background">
        <View className="flex-row items-center justify-between px-5 py-4">
          <Text accessibilityRole="header" className="text-xl font-semibold text-foreground">
            {t(mode === 'browse' ? 'ListBook.title' : editing ? 'ListBook.edit' : 'ListBook.create')}
          </Text>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} hitSlop={10}>
            <Text className="font-medium text-teal">{t('Common.close')}</Text>
          </Pressable>
        </View>
        <ScrollView
          key={mode}
          automaticallyAdjustKeyboardInsets
          contentContainerClassName="gap-5 px-5 pb-10"
          keyboardShouldPersistTaps="handled"
        >
          {error && <FormBanner tone="error">{t('Auth.genericError')}</FormBanner>}
          {mode === 'browse' ? (
            <>
              <ActionButton label={'＋ ' + t('ListBook.create')} onPress={() => setMode('create')} />
              <FormField label={o('search')} value={search} onChange={setSearch} />
              <ScrollView horizontal contentContainerClassName="gap-2">
                {filters.map((f) => (
                  <Choice key={f} label={o(f)} active={filter === f} press={() => setFilter(f)} />
                ))}
              </ScrollView>
              {lists
                .filter(
                  (l) =>
                    l.name.toLowerCase().includes(search.trim().toLowerCase()) &&
                    (filter === 'all' ||
                      (filter === 'active' && !l.archived) ||
                      (filter === 'shopping' && l.tripSources && !l.archived) ||
                      (filter === 'history' && l.tripSources && l.archived) ||
                      (filter === 'archived' && l.archived) ||
                      (filter === 'pinned' && l.pinned)),
                )
                .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
                .map((l) => {
                  const selected = l.id === currentListId;
                  const store = data?.chains.find((row) => row.chain.id === l.preferredChainId)?.chain;
                  return (
                    <View
                      key={l.id}
                      style={{ borderLeftWidth: 5, borderLeftColor: listAccent(l) }}
                      className={`rounded-[14px] border p-4 ${selected ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
                    >
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        onPress={() => {
                          switchList(l.id);
                          onClose();
                        }}
                        className="gap-2"
                      >
                        <View className="flex-row items-center gap-2">
                          <Text className="flex-1 text-lg font-semibold text-foreground">
                            {selected ? '✓ ' : ''}
                            {l.pinned ? '📌 ' : ''}
                            {listIcon(l)} {l.name}
                          </Text>
                          {store && <ChainLogo chain={store} size={22} />}
                        </View>
                        <Text className="text-sm text-slate">
                          {l.archived ? o('archived') + ' · ' : ''}
                          {l.budget ? l.budget + ' MKD · ' : ''}
                          {store?.name ?? t('ListBook.any')}
                        </Text>
                        <Text className="font-medium text-teal">
                          {t('ListBook.left', { count: l.remaining })} · {t('List.listCount', { count: l.count })}
                        </Text>
                      </Pressable>
                      {selected && (
                        <Pressable
                          accessibilityRole="button"
                          className="mt-3 border-t border-line pt-3"
                          onPress={() => {
                            setMode('edit');
                            setName(l.name);
                            setIcon(listIcon(l));
                            setAccent(listAccent(l));
                            setBudget(String(l.budget ?? ''));
                            setPinned(!!l.pinned);
                            setArchived(!!l.archived);
                            setMarket(l.preferredChainId ?? null);
                          }}
                        >
                          <Text className="font-semibold text-teal">{t('ListBook.edit')} →</Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })}
            </>
          ) : (
            <>
              <View
                className="flex-row items-center gap-3 rounded-2xl border border-line p-3"
                style={{ borderLeftWidth: 4, borderLeftColor: accent, backgroundColor: accent + '0d' }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={o('appearance')}
                  onPress={() => setAppearance(!appearance)}
                  className="h-14 w-14 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: accent + '22' }}
                >
                  <Text numberOfLines={1} className="text-3xl">
                    {icon || '🛒'}
                  </Text>
                </Pressable>
                <View className="flex-1">
                  <Text className="text-sm text-slate">{o('name')}</Text>
                  <TextInput
                    accessibilityLabel={o('name')}
                    maxLength={60}
                    selectTextOnFocus
                    returnKeyType="done"
                    value={name}
                    onChangeText={(text) => {
                      setCustomName(true);
                      setName(text);
                    }}
                    className="border-b border-line py-1 text-lg font-semibold text-foreground"
                  />
                </View>
              </View>
              {!editing && (
                <View className="gap-2">
                  <View className="flex-row items-center gap-2">
                    <Text className="flex-1 font-semibold text-foreground">{o('templates')}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                      hitSlop={8}
                      onPress={() => setExpanded(!expanded)}
                    >
                      <Text className="font-medium text-teal">
                        {expanded ? o('less') : o('all') + ' (' + templates.length + ')'} {expanded ? '−' : '+'}
                      </Text>
                    </Pressable>
                  </View>
                  <View className="flex-row flex-wrap justify-between gap-y-2">
                    {templates.map(([emoji, key], i) =>
                      !expanded && i > 4 && key !== 'pets' && key !== example ? null : (
                        <Pressable
                          key={key}
                          accessibilityRole="button"
                          accessibilityState={{ selected: example === key }}
                          style={{ width: '32%' }}
                          className={`items-center justify-center gap-1 rounded-xl border px-1 py-2 ${example === key ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
                          onPress={() => {
                            setExample(key);
                            if (!customName || !name.trim()) {
                              setCustomName(false);
                              setName(key === 'custom' ? '' : o(key));
                            }
                            setIcon(emoji);
                            setAccent(accents[i % accents.length]);
                          }}
                        >
                          <Text className="text-2xl">{emoji}</Text>
                          <Text className="text-center text-xs font-medium text-foreground">{o(key)}</Text>
                        </Pressable>
                      ),
                    )}
                  </View>
                  {example && example !== 'custom' && (
                    <Text className="rounded-xl bg-teal-soft p-3 text-sm text-foreground">
                      {o('suggested')} · {o(`ideas.${example}`)}
                    </Text>
                  )}
                </View>
              )}
              <View className="rounded-2xl border border-line bg-surface px-4">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: appearance }}
                  onPress={() => setAppearance(!appearance)}
                  className="flex-row items-center gap-3 py-4"
                >
                  <Text className="flex-1 font-semibold text-foreground">{o('appearance')}</Text>
                  <View className="h-5 w-5 rounded-full" style={{ backgroundColor: accent }} />
                  <Text className="text-foreground">{appearance ? '−' : '+'}</Text>
                </Pressable>
                {appearance && (
                  <View className="gap-3 border-t border-line py-4">
                    <FormField label={o('icon')} value={icon} onChange={(s) => setIcon(s.slice(0, 32))} />
                    <View className="flex-row flex-wrap gap-1">
                      {icons.map((i) => (
                        <Pressable
                          key={i}
                          accessibilityRole="button"
                          accessibilityState={{ selected: i === icon }}
                          onPress={() => setIcon(i)}
                          className={`h-11 w-11 items-center justify-center rounded-xl ${i === icon ? 'bg-teal-soft' : 'bg-background'}`}
                        >
                          <Text className="text-xl">{i}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text className="font-semibold text-foreground">{o('color')}</Text>
                    <View className="flex-row flex-wrap gap-2">
                      {accents.map((color) => (
                        <Pressable
                          key={color}
                          accessibilityLabel={color}
                          onPress={() => setAccent(color)}
                          style={{ backgroundColor: color }}
                          className="h-9 w-9 items-center justify-center rounded-full"
                        >
                          <Text className="text-white">{accent === color ? '✓' : ''}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}
              </View>
              <View className="gap-2">
                <Text className="font-medium text-foreground">{t('ListBook.market')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
                  {[undefined, ...(data?.chains ?? [])].map((row) => {
                    const id = row?.chain.id ?? null;
                    return (
                      <Pressable
                        key={id ?? 'any'}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: market === id }}
                        onPress={() => {
                          setMarket(id);
                        }}
                        className={`items-center justify-center gap-1 rounded-xl border px-4 py-3 ${market === id ? 'border-teal bg-teal-soft' : 'border-line bg-surface'}`}
                      >
                        {row && <ChainLogo chain={row.chain} size={22} />}
                        <Text className="text-sm text-foreground">{row?.chain.name ?? t('ListBook.any')}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Text className="text-sm text-slate">{t('ListBook.hint')}</Text>
              </View>
              <View className="flex-row items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2">
                <Text className="flex-1 font-medium text-foreground">{o('budget')}</Text>
                <TextInput
                  accessibilityLabel={o('budget')}
                  placeholder="—"
                  keyboardType="number-pad"
                  className="w-28 rounded-xl bg-background p-3 text-right text-foreground"
                  value={budget}
                  onChangeText={(s) => setBudget(s.replace(/\D/g, '').slice(0, 7))}
                />
              </View>
              <View className="flex-row flex-wrap gap-2">
                <Choice label={o('pinned')} active={pinned} press={() => setPinned(!pinned)} />
                {editing && !current?.tripSources && (
                  <Choice label={o('archived')} active={archived} press={() => setArchived(!archived)} />
                )}
              </View>
              {!editing && (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: fromFavourites }}
                  onPress={() => setFromFavourites(!fromFavourites)}
                  className="flex-row items-center gap-3 py-2"
                >
                  <View className="h-6 w-6 items-center justify-center rounded-control border border-teal">
                    {fromFavourites && <Text className="text-teal">✓</Text>}
                  </View>
                  <Text className="flex-1 text-foreground">{t('List.fromFavourites')}</Text>
                </Pressable>
              )}
              {editing && current && (
                <ConfirmButton
                  label={t('List.deleteList')}
                  confirmLabel={t('List.deleteConfirm')}
                  onConfirm={() =>
                    void deleteList()
                      .then(onClose)
                      .catch(() => setError(true))
                  }
                />
              )}
            </>
          )}
        </ScrollView>
        {mode !== 'browse' && (
          <View className="border-t border-line bg-surface px-5 py-3">
            <ActionButton
              label={t(editing ? 'ListBook.save' : 'List.create')}
              loading={busy}
              disabled={!name.trim()}
              onPress={() => void save()}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};
