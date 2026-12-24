import { useAuth } from '@/context/auth/useAuth.hook';
import { ListBook } from '@/components/lists/list-book/list-book';
import { ListSharing } from '@/components/discovery/list-sharing';
import { useLocale } from '@/context/locale/useLocale.hook';
import { listEstimate } from '@/utils/helpers/shopping.helpers';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { localName } from '@/utils/helpers/locale-name.helpers';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Share, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { formatWeight, isWeighed, withByWeight } from '@smetka/api-client';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { AccountButton } from '@/components/buttons/account-button/account-button.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ConfirmButton } from '@/components/buttons/confirm-button/confirm-button.component';
import { ListLineCard } from '@/components/cards/list-line-card/list-line-card.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { ShoppingListsModal } from '@/components/modals/shopping-lists-modal/shopping-lists-modal.component';
import { ContinueShopping } from '@/components/lists/continue-shopping/continue-shopping.component';
import { ShopScreen } from '@/components/layouts/shop-screen/shop-screen.component';
import { ShopProductSearch } from '@/components/lists/shop-product-search/shop-product-search.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

/** a failed save has its own notice above the list */
const SAVE_STATE_TEXT = { saved: 'savedToAccount', saving: 'saving', failed: undefined } as const;

// The List tab. Signed in: the account's lists (switch, rename, new, delete
// in the Lists sheet), "Add products" by search, today's lowest price per line and "Shop now", which
// opens Shopping with this list. Signed out there are no lists: the tab is
// Shopping itself (the phone's one session).
const ListScreen = () => {
  const {
    items: lines,
    isHydrated,
    isSaved,
    isLoadFailed,
    retryLoad,
    lists,
    currentListId,
    clear,
    has,
    toggle,
    openSaveState,
  } = useShoppingList();
  const t = useTranslations('List');
  const home = useTranslations('Home');
  const { isAuthenticated } = useAuth();

  const today = useTranslations('Today');
  const shopT = useTranslations('Shop');
  const { locale } = useLocale();
  const [isListsOpen, setIsListsOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  const ids = useMemo(() => lines.map((item) => item.id), [lines]);
  const pricesQuery = useListProductsQuery(ids);
  const items = useMemo(() => withByWeight(lines, pricesQuery.data?.items), [lines, pricesQuery.data]);
  const priceById = useMemo(
    () => new Map((pricesQuery.data?.items ?? []).map((product) => [product.goldProductId, product.price])),
    [pricesQuery.data],
  );

  if (!isHydrated) return <ScreenLoader />;
  if (!isAuthenticated)
    return (
      <ScreenShell title={shopT('title')} headerRight={<AccountButton />} edges={['top']} hasOwnNotice>
        <ShopScreen onLinkApplied={() => undefined} />
      </ScreenShell>
    );

  const isPriced = pricesQuery.isSuccess && !pricesQuery.isPlaceholderData;
  const { done, total, basket, missing } = listEstimate(items, priceById);
  const currentList = isSaved ? lists.find((list) => list.id === currentListId) : undefined;
  const title = currentList?.name || t('title');

  return (
    <ScreenShell
      title={title}
      edges={['top']}
      headerRight={
        <View className="shrink-0 flex-row items-center gap-4">
          {isSaved ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsListsOpen(true)}
              hitSlop={8}
              className="rounded-control border border-line px-3 py-1.5 active:bg-surface"
            >
              <Text className="text-sm font-medium text-foreground">{t('lists')}</Text>
            </Pressable>
          ) : !isAuthenticated ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={home('listSignIn')}
              onPress={() => router.push('/login')}
              hitSlop={8}
            >
              <Text className="font-medium text-teal">＋ {t('lists')}</Text>
            </Pressable>
          ) : null}
          <AccountButton />
        </View>
      }
    >
      {isLoadFailed ? (
        <View className="gap-2 px-5 pb-3">
          <FormBanner tone="error">{t('loadError')}</FormBanner>
          <ActionButton label={t('retry')} variant="secondary" onPress={retryLoad} />
        </View>
      ) : null}
      {isSaved && openSaveState === 'failed' ? (
        <Text accessibilityRole="alert" className="mx-5 mb-3 rounded-control bg-amber-soft p-3 text-sm text-foreground">
          {shopT('notSaved')}
        </Text>
      ) : null}
      {isSaved && (
        <View className="gap-3 px-5 pb-3">
          <ContinueShopping />
          <ListBook />
        </View>
      )}
      <FlatList
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        data={[...items].sort((a, b) => Number(a.checked) - Number(b.checked))}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListLineCard item={item} price={priceById.get(item.id)} isUnpriced={isPriced && !priceById.has(item.id)} />
        )}
        contentContainerClassName="flex-grow px-5 pb-6"
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            {/* above the totals, so the search stays put as products arrive */}
            {isSaved && isAdding ? (
              <ShopProductSearch has={has} onToggle={toggle} onDone={() => setIsAdding(false)} />
            ) : isSaved && items.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsAdding(true)}
                className="min-h-12 items-center justify-center rounded-card border border-dashed border-teal bg-teal-soft px-3"
              >
                <Text className="font-medium text-teal">＋ {shopT('addProducts')}</Text>
              </Pressable>
            ) : null}
            {items.length > 0 ? (
              <>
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
                                  .map(
                                    (i) =>
                                      (isWeighed(i) ? formatWeight(i.qty, locale) : i.qty + ' ×') +
                                      ' ' +
                                      localName(locale, { mk: i.name, en: i.nameEn }),
                                  ),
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
                      </>
                    ) : null}
                  </View>
                  {/* archived lists aren't shopped from (Shopping leaves them out) */}
                  {done < items.length && !currentList?.archived ? (
                    <ActionButton
                      label={shopT('shopNow')}
                      onPress={() =>
                        router.push(currentListId ? { pathname: '/shop', params: { list: currentListId } } : '/shop')
                      }
                    />
                  ) : null}
                  <View className="flex-row items-center justify-between gap-3">
                    <Text className="flex-1 text-sm text-slate">
                      {[
                        t('count', { count: items.length }),
                        !isSaved ? t('savedOnPhone') : SAVE_STATE_TEXT[openSaveState] && t(SAVE_STATE_TEXT[openSaveState]),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    <ConfirmButton label={t('clear')} confirmLabel={t('clearConfirm')} onConfirm={clear} />
                  </View>
              </>
            ) : null}
          </View>
        }
        ListFooterComponent={
          isSaved ? (
            <View className="pt-5">
              <ListSharing key={currentListId} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          isAdding ? null : (
          <View style={{ flexGrow: 1 }} className="w-full justify-center gap-4 py-6">
            <Text className="text-center text-base text-slate">{t('empty')}</Text>
            {isSaved ? (
              <ActionButton label={shopT('addProducts')} onPress={() => setIsAdding(true)} />
            ) : (
              <ActionButton label={t('findProducts')} variant="secondary" onPress={() => router.navigate('/search')} />
            )}
          </View>
          )
        }
      />
      {isSaved && isListsOpen ? <ShoppingListsModal isOpen onClose={() => setIsListsOpen(false)} /> : null}
    </ScreenShell>
  );
};

export default ListScreen;
