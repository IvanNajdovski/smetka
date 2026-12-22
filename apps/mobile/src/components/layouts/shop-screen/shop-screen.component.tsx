import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { SaveListModal } from '@/components/modals/save-list-modal/save-list-modal.component';
import { Stepper } from '@/components/navigation/stepper/stepper.component';
import { ShopProductsStep } from '@/components/steps/shop-products-step/shop-products-step.component';
import { ShopTripStep } from '@/components/steps/shop-trip-step/shop-trip-step.component';
import { ShopWhereStep } from '@/components/steps/shop-where-step/shop-where-step.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import type { TShopTrip } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { useShopSession } from '@/hooks/use-shop-session/use-shop-session.hook';

import { SHOP_UNDO_MS } from './shop-screen.constants';
import { ShopStepEnum, type IShopScreenProps } from './shop-screen.types';

// Shopping (apps/web's /shop): one trip in three steps. 1 Products: what to
// buy (lists, added products, left-out ones) and the trip we'd suggest.
// 2 Where to shop: every option, the route. 3 Shopping: the products by
// store, ticked off in the store, then Finish (with Undo). Under the title,
// where and how we shop in one line, opening the prefs sheet with the
// trip's budget. Not a list: no rename, share or delete; signed in, "Save
// as list" keeps the products as a new one. A trip under way opens on
// Shopping; a list's "Shop now" opens step 1 with that list alone.
export const ShopScreen = ({ listId, onListApplied }: IShopScreenProps) => {
  const t = useTranslations('Shop');
  const listT = useTranslations('List');
  const { isAuthenticated } = useAuth();
  const { isLoadFailed, retryLoad, lists } = useShoppingList();
  const session = useShopSession();
  const settings = useUserSettings();
  const { favourites } = useGuestFavourites();
  // the account's favourite chains, else the picked lists' own market
  const listChains = session.sources
    .filter((s) => s.isPicked)
    .flatMap((s) => lists.find((l) => l.id === s.id)?.preferredChainId ?? []);
  const preferredKey = (settings.favourites.length ? settings.favourites : listChains).join();
  const preferredChainIds = useMemo(() => (preferredKey ? preferredKey.split(',') : []), [preferredKey]);
  const shop = useShopPlan(
    session.items.map((i) => ({ id: i.id, qty: i.qty })),
    session.isReady && session.items.length > 0,
    preferredChainIds,
  );
  const ids = useMemo(() => session.items.map((i) => i.id), [session.items]);
  const prices = useListProductsQuery(ids);

  const scroll = useRef<ScrollView>(null);
  const [step, setStep] = useState<ShopStepEnum>();
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  // a list's "Shop now" while a trip with ticks is under way
  const [pendingList, setPendingList] = useState<string>();
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  // the trip picked on "Where to shop", for the answer it was picked from
  const [picked, setPicked] = useState<{ trip: TShopTrip; for: unknown }>();

  const lowest = useMemo(
    () => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])),
    [prices.data],
  );
  const isPriced = prices.isSuccess && !prices.isPlaceholderData;
  const priceOf = (id: string) => lowest.get(id);
  const canShop = session.mode === 'trip' || (session.mode === 'guest' && session.items.length > 0);
  const open = step ?? ShopStepEnum.Products;
  const isUnderWay = session.mode === 'trip' || (session.mode === 'guest' && session.items.some((i) => i.checked));
  const startLabel = isUnderWay ? t('continueShopping') : t('startShopping');
  const isStartDisabled = session.isBusy || session.items.length === 0;
  const trip = picked && picked.for === shop.result ? picked.trip : shop.recommended;
  const pendingName = lists.find((l) => l.id === pendingList)?.name ?? '';

  const go = (next: ShopStepEnum) => {
    setStep(next);
    setError(undefined);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const startShopping = async () => {
    setNotice(undefined);
    if (await session.start()) go(ShopStepEnum.Shopping);
    else setError(t('startFailed'));
  };
  const saveAsList = async (name: string) => {
    try {
      await session.saveAsList(name);
      setNotice(t('savedAsList', { name }));
    } catch {
      setError(t('saveAsListFailed'));
    }
  };
  const switchToPending = async () => {
    if (!pendingList) return;
    await session.startOver();
    session.pickOnly(pendingList);
    setPendingList(undefined);
    go(ShopStepEnum.Products);
  };
  const undoFinish = async () => {
    if (await session.undoFinish()) {
      setNotice(undefined);
      go(ShopStepEnum.Shopping);
    } else setError(t('finishFailed'));
  };
  const onFinished = () => {
    setNotice(t(session.mode === 'trip' ? 'finishedTrip' : 'finished'));
    go(ShopStepEnum.Products);
  };

  // Undo stays a few seconds, then the finish is final
  useEffect(() => {
    if (!session.canUndoFinish) return;
    const timer = setTimeout(session.forgetFinish, SHOP_UNDO_MS);
    return () => clearTimeout(timer);
  }, [session.canUndoFinish]); // eslint-disable-line react-hooks/exhaustive-deps

  // a trip under way opens on Shopping
  useEffect(() => {
    if (!session.isReady || step !== undefined) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStep(canShop && session.mode === 'trip' ? ShopStepEnum.Shopping : ShopStepEnum.Products);
  }, [session.isReady, session.mode, canShop, step]);

  // a list's "Shop now": that list alone, on the first step; a trip on other
  // lists is replaced at once while nothing is ticked, else asked first
  useEffect(() => {
    if (!session.isReady || !listId) return;
    onListApplied();
    /* eslint-disable react-hooks/set-state-in-effect */
    setStep(ShopStepEnum.Products);
    if (session.mode === 'draft') session.pickOnly(listId);
    else if (session.mode === 'trip') {
      if (session.sources.length === 1 && session.sources[0].id === listId) return;
      if (session.items.some((i) => i.checked)) setPendingList(listId);
      else void session.startOver().then(() => session.pickOnly(listId));
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [session.isReady, listId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session.isReady && !isLoadFailed) return <ScreenLoader />;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ScrollView ref={scroll} contentContainerClassName="gap-4 px-5 py-4" keyboardShouldPersistTaps="handled">
        <ShopLocationBar shop={shop} budget={session.budget} onBudget={session.setBudget} />
        {session.mode === 'guest' && !isAuthenticated ? (
          <Pressable accessibilityRole="link" onPress={() => router.push('/login')}>
            <Text className="text-sm text-slate">
              {t('guestHint')} <Text className="font-medium text-teal">{t('logIn')} →</Text>
            </Text>
          </Pressable>
        ) : null}
        {isLoadFailed ? (
          <View className="gap-2">
            <FormBanner tone="error">{listT('loadError')}</FormBanner>
            <ActionButton label={listT('retry')} variant="secondary" onPress={retryLoad} />
          </View>
        ) : null}

        <Stepper
          current={open}
          onSelect={(index) => (index === ShopStepEnum.Shopping && !canShop ? void startShopping() : go(index))}
          steps={[
            { label: t('stepProducts'), isDone: open > ShopStepEnum.Products },
            { label: t('stepWhere'), isDone: open > ShopStepEnum.Where, isDisabled: session.items.length === 0 },
            { label: t('stepShopping'), isDisabled: !canShop && (session.mode !== 'draft' || isStartDisabled) },
          ]}
        />

        {pendingList ? (
          <View className="gap-2 rounded-control bg-amber-soft p-3">
            <Text className="text-sm text-foreground">{t('pendingList', { name: pendingName })}</Text>
            <View className="flex-row gap-4">
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void switchToPending()}>
                <Text className="font-medium text-teal">{t('pendingSwitch')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setPendingList(undefined)}>
                <Text className="text-slate">{t('pendingKeep')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {notice ? (
          <View accessibilityRole="summary" className="flex-row items-center gap-3 rounded-control bg-teal-soft p-3">
            <Text className="flex-1 text-sm text-foreground">{notice}</Text>
            {session.canUndoFinish ? (
              <Pressable accessibilityRole="button" hitSlop={8} disabled={session.isBusy} onPress={() => void undoFinish()}>
                <Text className="font-semibold text-teal underline">{t('undo')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {error ? <FormBanner tone="error">{error}</FormBanner> : null}

        {open === ShopStepEnum.Products ? (
          <ShopProductsStep
            session={session}
            shop={shop}
            priceOf={priceOf}
            isPriced={isPriced}
            favourites={session.mode === 'guest' ? favourites : []}
            onStart={() => void startShopping()}
            onOptions={() => go(ShopStepEnum.Where)}
            startLabel={startLabel}
            isStartDisabled={isStartDisabled}
            onSaveAsList={session.mode === 'guest' ? undefined : () => setIsSaveOpen(true)}
          />
        ) : open === ShopStepEnum.Where ? (
          <ShopWhereStep
            session={session}
            shop={shop}
            preferredChainIds={preferredChainIds}
            onPlan={(plan) => setPicked({ trip: plan, for: shop.result })}
            onBack={() => go(ShopStepEnum.Products)}
            onStart={() => void startShopping()}
            startLabel={startLabel}
            isStartDisabled={isStartDisabled}
          />
        ) : (
          <ShopTripStep
            session={session}
            trip={trip}
            priceOf={priceOf}
            isPriced={isPriced}
            onFinished={onFinished}
            onSaveAsList={session.mode === 'guest' ? undefined : () => setIsSaveOpen(true)}
          />
        )}
      </ScrollView>
      {isSaveOpen ? (
        <SaveListModal name={t('savedListName')} onSave={saveAsList} onClose={() => setIsSaveOpen(false)} />
      ) : null}
    </SafeAreaView>
  );
};
