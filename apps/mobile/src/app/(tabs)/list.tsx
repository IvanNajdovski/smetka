import { useAuth } from '@/context/auth/useAuth.hook';
import { ListBook } from '@/components/lists/list-book/list-book';
import { ListSharing } from '@/components/discovery/list-sharing';
import { StorageServices } from '@/utils/services/storage.services';
import { useLocale } from '@/context/locale/useLocale.hook';
import { listEstimate } from '@/utils/helpers/shopping.helpers';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { router } from 'expo-router';
import { useMemo, useState, useEffect } from 'react';
import { FlatList, Pressable, Share, Text, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ListLineCard } from '@/components/cards/list-line-card/list-line-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { ShoppingListsModal } from '@/components/modals/shopping-lists-modal/shopping-lists-modal.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

// The shopping list: on the phone signed out, the account's lists signed in
// (switch, rename, new, delete in the Lists sheet); today's lowest price per
// line, and "Where to buy" over 1-3 stores
const ListScreen = () => {
  const { items, isHydrated, isSaved, isLoadFailed, retryLoad, lists, currentListId, clear } = useShoppingList();
  const t = useTranslations('List');
  const home = useTranslations('Home');
  const { isAuthenticated } = useAuth();

  const today = useTranslations('Today');
  const { locale } = useLocale();
  const [budgets, setBudgets] = useState<Record<string, string>>({});
  const key = currentListId ?? 'local';
  const savedBudget=lists.find(l=>l.id===currentListId)?.budget; const budget=savedBudget?String(savedBudget):budgets[key]??'';
  const storageKey = 'list.budget.' + key;
  useEffect(() => {
    let active = true;
    void StorageServices.get<string>(storageKey).then((value) => {
      if (active && typeof value === 'string' && /^\d{1,7}$/.test(value))
        setBudgets((prev) => ({ ...prev, [key]: prev[key] ?? value }));
    });
    return () => {
      active = false;
    };
  }, [key, storageKey]);
  const [isListsOpen, setIsListsOpen] = useState(false);

  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const pricesQuery = useListProductsQuery(ids);
  const priceById = useMemo(
    () => new Map((pricesQuery.data?.items ?? []).map((product) => [product.goldProductId, product.price])),
    [pricesQuery.data],
  );

  if (!isHydrated) return <ScreenLoader />;

  const isPriced = pricesQuery.isSuccess && !pricesQuery.isPlaceholderData;
  const { done, total, basket, missing } = listEstimate(items, priceById);
  const balance = Number(budget) - basket;
  const title = (isSaved && lists.find((list) => list.id === currentListId)?.name) || t('title');

  return (
    <ScreenShell
      title={title}
      edges={['top']}
      headerRight={
        isSaved ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsListsOpen(true)}
            hitSlop={8}
            className="rounded-control border border-line px-3 py-1.5 active:bg-surface"
          >
            <Text className="text-sm font-medium text-foreground">{t('lists')}</Text>
          </Pressable>
        ) : !isAuthenticated ? (
          <Pressable accessibilityRole="link" accessibilityLabel={home('listSignIn')} onPress={() => router.push('/login')} hitSlop={8}>
            <Text className="font-medium text-teal">＋ {t('lists')}</Text>
          </Pressable>
        ) : undefined
      }
    >
      {isLoadFailed ? (
        <View className="gap-2 px-5 pb-3">
          <FormBanner tone="error">{t('loadError')}</FormBanner>
          <ActionButton label={t('retry')} variant="secondary" onPress={retryLoad} />
        </View>
      ) : null}
      {isSaved && <View className="px-5 pb-3"><ListBook/></View>}
      <FlatList
        className="flex-1"
        data={[...items].sort((a, b) => Number(a.checked) - Number(b.checked))}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListLineCard item={item} price={priceById.get(item.id)} isUnpriced={isPriced && !priceById.has(item.id)} />
        )}
        contentContainerClassName="flex-grow px-5 pb-6"
        ListHeaderComponent={
          items.length > 0 ? (
            <View className="gap-3 pb-2">
              <View className="gap-3 rounded-2xl bg-surface p-4">
                <View className="flex-row items-center justify-between">
                  <Text className="text-lg font-semibold text-foreground">
                    {today('progress', { done, total: items.length })}
                  </Text>
                  {done < items.length ? (
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() =>
                        void Share.share({
                          message: [
                            title,
                            ...items
                              .filter((i) => !i.checked)
                              .map((i) => i.qty + ' × ' + localName(locale, { mk: i.name, en: i.nameEn })),
                          ].join('\n'),
                        }).catch(() => undefined)
                      }
                    >
                      <Text className="font-medium text-teal">{today('share')}</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View className="h-2 overflow-hidden rounded-full bg-line">
                  <View className="h-2 bg-teal" style={{ width: `${(100 * done) / items.length}%` }} />
                </View>
                {isPriced ? (
                  <>
                    <Text className="text-sm text-slate">{today('basket')}</Text>
                    <Text className="text-2xl font-semibold text-foreground">
                      {formatDenars(basket, locale)} / {formatDenars(total, locale)}
                    </Text>
                    {missing ? (
                      <Text className="text-sm text-amber">{today('excluded', { count: missing })}</Text>
                    ) : null}
                    <View className="flex-row items-center gap-3">
                      <Text className="flex-1 text-sm text-slate">{today('budget')}</Text>
                      <TextInput
                        accessibilityLabel={today('budget')}
                        editable={!savedBudget}
                        keyboardType="number-pad"
                        placeholder="—"
                        value={budget}
                        maxLength={7}
                        className="w-28 rounded-xl border border-line p-3 text-right text-foreground"
                        onChangeText={(text) => {
                          const value = text.replace(/[^0-9]/g, '');
                          setBudgets((prev) => ({ ...prev, [key]: value }));
                          void StorageServices.set(storageKey, value);
                        }}
                      />
                    </View>
                    {budget ? (
                      <Text className={balance < 0 ? 'text-danger' : 'text-teal'}>
                        {today(balance < 0 ? 'over' : 'left', { amount: formatDenars(Math.abs(balance), locale) })}
                      </Text>
                    ) : null}
                  </>
                ) : null}
              </View>
              {done < items.length ? (
                <ActionButton label={t('shopThisList')} onPress={() => router.push('/shop-plan')} />
              ) : null}
              <View className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-sm text-slate">
                  {t('count', { count: items.length })} · {isSaved ? t('savedToAccount') : t('savedOnPhone')}
                </Text>
                <ConfirmButton label={t('clear')} confirmLabel={t('clearConfirm')} onConfirm={clear} />
              </View>
            </View>
          ) : null
        }
        ListFooterComponent={
          isSaved ? (
            <View className="pt-5">
              <ListSharing key={currentListId} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={{ flexGrow: 1 }} className="w-full justify-center gap-4 py-6">
            <Text className="text-center text-base text-slate">{t('empty')}</Text>
            <ActionButton label={t('findProducts')} variant="secondary" onPress={() => router.navigate('/search')} />
          </View>
        }
      />
      {isSaved && isListsOpen ? <ShoppingListsModal isOpen onClose={() => setIsListsOpen(false)} /> : null}
    </ScreenShell>
  );
};

export default ListScreen;
