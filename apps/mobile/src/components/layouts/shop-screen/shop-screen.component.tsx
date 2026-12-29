import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { localDay, withByWeight } from '@smetka/api-client';

import { useListProductsQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { OfflineNotice } from '@/components/indicators/offline-notice/offline-notice.component';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { ShopMenu } from '@/components/buttons/shop-menu/shop-menu.component';
import { AccountError } from '@/components/indicators/account-error/account-error.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ShopActionBar } from '@/components/layouts/shop-action-bar/shop-action-bar.component';
import { EndShoppingCard } from '@/components/cards/end-shopping-card/end-shopping-card.component';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { SaveListModal } from '@/components/modals/save-list-modal/save-list-modal.component';
import { Stepper } from '@/components/navigation/stepper/stepper.component';
import { ShopProductsStep } from '@/components/steps/shop-products-step/shop-products-step.component';
import { ShopTripStep } from '@/components/steps/shop-trip-step/shop-trip-step.component';
import { ShopWhereStep } from '@/components/steps/shop-where-step/shop-where-step.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { basketSpent, planForChoice, type IShopChoice } from '@/hooks/use-shop-plan/use-shop-plan.helpers';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { useShopSession } from '@/hooks/use-shop-session/use-shop-session.hook';
import { formatDenars } from '@/utils/helpers/format.helpers';
import { RatingServices } from '@/utils/services/rating.services';
import { StorageServices } from '@/utils/services/storage.services';

import { SHOP_CHOICE_STORAGE_KEY, SHOP_UNDO_MS } from './shop-screen.constants';
import { ShopStepEnum, type IDatedChoice, type IShopScreenProps } from './shop-screen.types';

// Shopping (apps/web's /shop): one trip in three steps. 1 Products: what to
// buy (lists, added products, left-out ones) and the trip we'd suggest.
// 2 Where to shop: every option, the route. 3 Shopping: the products by
// store, ticked off in the store, then Finish (with Undo). Under the title,
// where and how we shop in one line, opening the prefs sheet with the
// trip's budget. Not a list: no rename, share or delete; signed in, "Save
// as list" keeps the products as a new one. A trip under way opens on
// Shopping; a list's "Shop now" opens step 1 with that list alone.
export const ShopScreen = ({ listId, opensWhere, onLinkApplied }: IShopScreenProps) => {
  const t = useTranslations('Shop');
  const listT = useTranslations('List');
  const { isAuthenticated, isUserFailed } = useAuth();
  const { locale } = useLocale();
  const { isLoadFailed, retryLoad, lists, saveState } = useShoppingList();
  const navigation = useNavigation();
  const shopSession = useShopSession();
  const ids = useMemo(() => shopSession.items.map((i) => i.id), [shopSession.items]);
  const prices = useListProductsQuery(ids);
  // a guest's lines, and ones just added, learn here that they're sold by weight
  const items = useMemo(() => withByWeight(shopSession.items, prices.data?.items), [shopSession.items, prices.data]);
  const session = { ...shopSession, items };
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
    // a draft has no trip: one ended on the website mustn't leave its place behind
    session.mode !== 'draft',
    session.mode === 'trip',
  );

  const scroll = useRef<ScrollView>(null);
  const [step, setStep] = useState<ShopStepEnum>();
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  // Cancel was tapped: "End this shopping?" shows
  const [isEndAsked, setIsEndAsked] = useState(false);
  // a list's "Shop now" while a trip on other lists is under way
  const [pendingList, setPendingList] = useState<string>();
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const [isFinishFailed, setIsFinishFailed] = useState(false);
  // the store picked on "Where to shop", kept on the phone: a refreshed
  // answer gives the same store's trip, never falls back to the suggestion.
  // Only for its day: the next day's plan has other stores open
  const [pickedOn, setPickedOn] = useState<IDatedChoice>();
  const picked = pickedOn?.day === localDay(new Date()) ? pickedOn.choice : undefined;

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
  const isStartDisabled = session.isBusy || session.isSaving || session.items.length === 0;
  const pickedTrip = useMemo(
    () => (picked && shop.result ? planForChoice(shop.result, shop.preference, picked) : undefined),
    [picked, shop.result, shop.preference],
  );
  const trip = pickedTrip ?? shop.recommended;
  const pendingName = lists.find((l) => l.id === pendingList)?.name ?? '';
  const done = session.items.filter((i) => i.checked).length;
  // signed in, Finish writes to the account: not while edits wait to be sent
  const isUnsaved = session.mode !== 'guest' && saveState === 'failed';
  const products = t('itemsTitle', { count: session.items.length });
  const found = trip ? session.items.length - trip.missing.length : 0;
  // the step's one action, always under the content
  const bar =
    session.items.length === 0
      ? undefined
      : open === ShopStepEnum.Shopping
        ? {
            summary: `${t('basketCount', { done, total: session.items.length })} · ${formatDenars(basketSpent(session.items, trip, priceOf), locale)}`,
            detail: isUnsaved ? t('finishOffline') : t(session.mode === 'trip' ? 'finishHintTrip' : 'finishHint'),
            actionLabel: t('finish'),
            isDisabled: session.isBusy || session.isSaving || done === 0,
          }
        : {
            summary:
              open === ShopStepEnum.Where && trip
                ? `${trip.stores.map((s) => s.chain.name).join(' + ')} · ${formatDenars(trip.total, locale)}`
                : trip
                  ? `${products} · ${formatDenars(trip.total, locale)}`
                  : products,
            detail: trip ? t('foundOf', { found, total: session.items.length }) : undefined,
            actionLabel: startLabel,
            isDisabled: isStartDisabled,
          };

  const pick = (choice: IShopChoice | undefined) => {
    const dated = choice && { choice, day: localDay(new Date()) };
    setPickedOn(dated);
    if (dated) void StorageServices.set(SHOP_CHOICE_STORAGE_KEY, dated);
    else void StorageServices.delete(SHOP_CHOICE_STORAGE_KEY);
  };
  const go = (next: ShopStepEnum) => {
    setStep(next);
    setError(undefined);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const startShopping = async () => {
    setNotice(undefined);
    // before it starts: the trip reads its place at once, never an earlier trip's
    if (!isUnderWay) await shop.holdPlace();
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
    shop.releasePlace();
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
  const finish = async () => {
    setIsFinishFailed(false);
    // before finish() empties them
    const hasBought = session.items.some((i) => i.checked);
    if (!(await session.finish())) return setIsFinishFailed(true);
    onFinished();
    if (hasBought) void RatingServices.tripFinished();
  };
  const onFinished = () => {
    setIsEndAsked(false);
    setIsFinishFailed(false);
    // the next trip starts from the suggestion again
    pick(undefined);
    shop.releasePlace();
    setNotice(t(session.mode === 'trip' ? 'finishedTrip' : 'finished'));
    go(ShopStepEnum.Products);
  };
  const askEnd = () => {
    setIsEndAsked(true);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const cancelTrip = async () => {
    await session.cancel();
    setIsEndAsked(false);
    setIsFinishFailed(false);
    pick(undefined);
    shop.releasePlace();
    setNotice(t('cancelledTrip'));
    go(ShopStepEnum.Products);
  };

  // Back (the phone's button, the header's arrow or swipe) goes a step back
  // before it leaves; only while this screen is showing
  useFocusEffect(
    useCallback(() => {
      if (open === ShopStepEnum.Products) return;
      const back = () => {
        go(open - 1);
        return true;
      };
      const hardware = BackHandler.addEventListener('hardwareBackPress', back);
      const leave = navigation.addListener('beforeRemove', (event) => {
        event.preventDefault();
        back();
      });
      return () => {
        hardware.remove();
        leave();
      };
    }, [open, navigation]),
  );

  // the store picked before, read once
  useEffect(() => {
    void StorageServices.get<IDatedChoice>(SHOP_CHOICE_STORAGE_KEY).then((saved) => {
      // before 2026-12-28 it was the choice alone, without its day: dropped
      if (typeof saved?.choice?.id === 'string')
        setPickedOn({
          day: saved.day,
          choice: { id: saved.choice.id, only: saved.choice.only === true, closest: saved.choice.closest },
        });
    });
  }, []);

  // the shopping was closed, however (Clear, Start over, on the website): the
  // next one starts from the suggestion and from where the phone is then
  const hasShopping = session.mode !== 'draft' && session.items.length > 0;
  const hadShopping = useRef(false);
  useEffect(() => {
    if (!session.isReady) return;
    if (hadShopping.current && !hasShopping) {
      pick(undefined);
      shop.releasePlace();
    }
    hadShopping.current = hasShopping;
  }, [session.isReady, hasShopping]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // a list's "Shop now": that list alone, on the first step or on Where
  // to shop; a trip on other
  // lists is never dropped silently (its added products and ticks would go)
  useEffect(() => {
    if (!session.isReady || (!listId && !opensWhere)) return;
    onLinkApplied();
    /* eslint-disable react-hooks/set-state-in-effect */
    setStep(opensWhere ? ShopStepEnum.Where : ShopStepEnum.Products);
    if (!listId) return;
    if (session.mode === 'draft') session.pickOnly(listId);
    else if (session.mode === 'trip') {
      const picked = session.sources.filter((s) => s.isPicked);
      if (picked.length === 1 && picked[0].id === listId) return;
      setPendingList(listId);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [session.isReady, listId, opensWhere]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isUserFailed)
    return (
      <View className="flex-1 bg-background px-5 py-4">
        <AccountError />
      </View>
    );
  if (!session.isReady && !isLoadFailed) return <ScreenLoader />;

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <OfflineNotice pricesAt={shop.answeredAt} />
      <ScrollView ref={scroll} contentContainerClassName="gap-4 px-5 py-4" keyboardShouldPersistTaps="handled">
        <View className="flex-row items-center gap-1">
          <View className="flex-1">
            <ShopLocationBar shop={shop} budget={session.budget} onBudget={session.setBudget} />
          </View>
          <ShopMenu
            isBusy={session.isBusy}
            onSaveAsList={session.mode !== 'guest' && session.items.length > 0 ? () => setIsSaveOpen(true) : undefined}
            onCancel={session.canCancel && !isEndAsked ? askEnd : undefined}
          />
        </View>
        {isEndAsked && session.canCancel ? <EndShoppingCard onEnd={cancelTrip} onKeep={() => setIsEndAsked(false)} /> : null}
        {session.mode === 'guest' && !isAuthenticated ? (
          <Pressable accessibilityRole="link" onPress={() => router.push('/login')}>
            <Text className="text-sm text-slate">
              {t('guestHint')} <Text className="font-medium text-teal">{t('logIn')} →</Text>
            </Text>
          </Pressable>
        ) : null}
        {session.mode !== 'guest' && saveState === 'failed' ? (
          <Text accessibilityRole="alert" className="rounded-control bg-amber-soft p-3 text-sm text-foreground">
            {t('notSaved')}
          </Text>
        ) : null}
        {isLoadFailed ? (
          <View className="gap-2">
            <FormBanner tone="error">{listT('loadError')}</FormBanner>
            <ActionButton label={listT('retry')} variant="secondary" onPress={retryLoad} />
          </View>
        ) : null}

        <Stepper
          current={open}
          onSelect={(index) => {
          // what was said about the last trip, unless it still offers Undo
          if (!session.canUndoFinish) setNotice(undefined);
          if (index === ShopStepEnum.Shopping && !canShop) void startShopping();
          else go(index);
        }}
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
            products={prices.data?.items}
            favourites={session.mode === 'guest' ? favourites : []}
            onOptions={() => go(ShopStepEnum.Where)}
            onPick={pick}
          />
        ) : open === ShopStepEnum.Where ? (
          <ShopWhereStep
            session={session}
            shop={shop}
            preferredChainIds={preferredChainIds}
            picked={picked}
            onPick={pick}
          />
        ) : (
          <ShopTripStep
            session={session}
            trip={trip}
            priceOf={priceOf}
            isPriced={isPriced}
            isFinishFailed={isFinishFailed}
          />
        )}
      </ScrollView>
      {bar ? (
        <ShopActionBar
          {...bar}
          isLoading={session.isBusy}
          onAction={() => void (open === ShopStepEnum.Shopping ? finish() : startShopping())}
        />
      ) : null}
      {isSaveOpen ? (
        <SaveListModal name={t('savedListName')} onSave={saveAsList} onClose={() => setIsSaveOpen(false)} />
      ) : null}
    </SafeAreaView>
  );
};
