import { Combine } from './combine';
import { listIcon } from '@smetka/api-client';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { ScrollRow } from '@/components/carousels/scroll-row/scroll-row.component';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { ShoppingListsModal } from '@/components/modals/shopping-lists-modal/shopping-lists-modal.component';

export function ListBook() {
  const { lists, isSaved, currentListId, switchList } = useShoppingList();
  const { data } = useChainDirectoryQuery();
  const [creating, setCreating] = useState(false);
  const t = useTranslations('ListBook');
  const o = useTranslations('Organizer');
  if (!isSaved) return null;
  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between">
        <Text className="font-semibold text-foreground">
          {t('title')} · {lists.length}
        </Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setCreating(true)}>
          <Text className="font-semibold text-teal">＋ {t('create')}</Text>
        </Pressable>
      </View>
      <ScrollRow label={t('title')}>
        {lists
          .filter((l) => !l.archived || l.id === currentListId)
          .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
          .map((list) => {
            const current = currentListId === list.id;
            const chain = data?.chains.find((row) => row.chain.id === list.preferredChainId)?.chain;
            return (
              <Pressable
                key={list.id}
                accessibilityRole="button"
                accessibilityState={{ selected: current }}
                onPress={() => switchList(list.id)}
                className={`w-40 gap-1 rounded-card p-3 ${current ? 'bg-teal-soft' : 'bg-surface'}`}
              >
                <View className="flex-row items-center gap-1">
                  <Text numberOfLines={1} className={`flex-1 font-semibold ${current ? 'text-teal' : 'text-foreground'}`}>
                    {current ? '✓ ' : ''}
                    {list.pinned ? '📌 ' : ''}
                    {listIcon(list)} {list.name}
                  </Text>
                  {chain && <ChainLogo chain={chain} size={16} />}
                </View>
                <Text numberOfLines={1} className="text-xs text-slate">
                  {chain?.name ?? t('any')} · {t('left', { count: list.remaining })}
                </Text>
              </Pressable>
            );
          })}
      </ScrollRow>
      {/* one line: a long label shrinks to fit rather than wrap */}
      <View className="flex-row items-center justify-between gap-3">
        <Combine />
        <Pressable accessibilityRole="link" className="shrink py-2" onPress={() => router.push('/shop')}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className="text-sm font-semibold text-teal">
            {o('shopSeveral')}
          </Text>
        </Pressable>
      </View>
      {creating && <ShoppingListsModal isOpen startNew onClose={() => setCreating(false)} />}
    </View>
  );
}
