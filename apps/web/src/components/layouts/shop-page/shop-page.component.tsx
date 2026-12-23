'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { withByWeight } from '@smetka/api-client';
import { Skeleton } from '@smetka/ui';

import { useListProductsQuery } from '@/api/queries/shop/shop.queries';
import { ModalTypeEnum } from '@/context/modal/Modal.context.types';
import { useModal } from '@/context/modal/useModal.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import { useShopChains } from '@/hooks/use-shop-chains/use-shop-chains.hook';
import { useShopPlan } from '@/hooks/use-shop-plan/use-shop-plan.hook';
import { useOnline } from '@/hooks/use-online/use-online.hook';
import { useShopSession } from '@/hooks/use-shop-session/use-shop-session.hook';
import { Link } from '@/i18n/navigation';
import { SIGNUP_ENABLED } from '@/utils/constants/features.constants';
import { authHref } from '@/utils/helpers/return-to.helpers';
import { LocalStorageService } from '@/utils/services/local-storage.services';

import { ListStatus } from '@/components/indicators/list-status/list-status.component';
import { SaveStatusIcon } from '@/components/indicators/save-status-icon/save-status-icon.component';
import { ListsLoadFailed } from '@/components/indicators/lists-load-failed/lists-load-failed.component';
import { EndShoppingCard } from '@/components/cards/end-shopping-card/end-shopping-card.component';
import { ShopLocationBar } from '@/components/layouts/shop-location-bar/shop-location-bar.component';
import { Stepper } from '@/components/navigation/stepper/stepper.component';
import { ShopProductsStep } from '@/components/steps/shop-products-step/shop-products-step.component';
import { ShopTripStep } from '@/components/steps/shop-trip-step/shop-trip-step.component';
import { ShopWhereStep } from '@/components/steps/shop-where-step/shop-where-step.component';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';

import { SHOP_LIST_PARAM, SHOP_STEP_HASHES, SHOP_TAB_STORAGE_KEY, SHOP_UNDO_MS } from './shop-page.constants';
import { ShopStepEnum } from './shop-page.types';

// /shop: one shopping trip in three steps. 1 Products: what to buy (lists,
// added products, left-out ones) and the trip we'd suggest. 2 Where to shop:
// every option, the map and route. 3 Shopping: the products by chain, ticked
// off in the store, then Finish (with Undo). Beside the title, where and
// how we shop in one line (`ShopLocationBar`), opening the prefs sheet with
// the trip's budget.
// Not a list: no rename, share or delete; signed in, "Save as list" keeps the
// products as a new one. The step is in the address (#where, #shopping) so a
// reload in the store stays put; a trip under way opens on Shopping.
// A list's "Shop now" opens /shop?list=<id> on the first step with that list.
export const ShopPage = () => {
  const { openModal } = useModal();
  const t = useTranslations('Shop');
  const { isHydrated: isAuthHydrated, isUserLoading, isAuthenticated, accessToken } = useAuth();
  const { isLoadFailed, retryLoad, lists } = useShoppingList();
  const shopSession = useShopSession();
  const isOnline = useOnline();
  const chains = useShopChains();
  const { favourites } = useGuestFavourites();
  const prices = useListProductsQuery(shopSession.items.map((i) => i.id));
  // a guest's lines, and ones just added, learn here that they're sold by weight
  const items = useMemo(() => withByWeight(shopSession.items, prices.data?.items), [shopSession.items, prices.data]);
  const session = { ...shopSession, items };
  // the account's favourite chains, else the picked lists' own market
  const listChains = session.sources
    .filter((s) => s.isPicked)
    .flatMap((s) => lists.find((l) => l.id === s.id)?.preferredChainId ?? []);
  const plan = useShopPlan(
    session.items.map((i) => ({ id: i.id, qty: i.qty })),
    session.isReady && session.items.length > 0,
    chains.ids.length ? chains.ids : listChains,
    session.budget,
  );

  const restoredTab = useRef(false);
  const [step, setStep] = useState<ShopStepEnum | undefined>(undefined);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  // Cancel was tapped: "End this shopping?" shows
  const [isEndAsked, setIsEndAsked] = useState(false);
  // a list's "Shop now" while another trip is under way
  const [pendingList, setPendingList] = useState<string>();

  const isResolvingAuth = !isAuthHydrated || (Boolean(accessToken) && isUserLoading);
  const lowestOf = useMemo(() => new Map((prices.data?.items ?? []).map((p) => [p.goldProductId, p.price])), [prices.data]);
  const priceOf = (id: string) => lowestOf.get(id);
  const canShop = session.mode === 'trip' || (session.mode === 'guest' && session.items.length > 0);
  const wanted = step ?? ShopStepEnum.Products;
  // a step that isn't open (any more) shows the first: Back after Finish
  // must not reopen a finished trip's Shopping step
  const open =
    (wanted === ShopStepEnum.Shopping && !canShop) || (wanted === ShopStepEnum.Where && session.items.length === 0)
      ? ShopStepEnum.Products
      : wanted;
  const isUnderWay = session.mode === 'trip' || (session.mode === 'guest' && session.items.some((i) => i.checked));
  const startLabel = isUnderWay ? t('continueShopping') : t('startShopping');
  // signed in, starting makes the account's trip: it needs the connection
  const isStartDisabled =
    session.isBusy || session.isSaving || session.items.length === 0 || (session.mode === 'draft' && !isOnline);
  // picking a store tab is remembered, so a reload in the store keeps it
  const shop = {
    ...plan,
    selectTab: (id: string) => {
      LocalStorageService.set(SHOP_TAB_STORAGE_KEY, id);
      plan.selectTab(id);
    },
  };
  const pendingName = lists.find((l) => l.id === pendingList)?.name;

  // each step is a history entry, so Back goes a step back before leaving
  const go = (next: ShopStepEnum) => {
    setError(undefined);
    if (next !== open) {
      const { pathname, search } = window.location;
      window.history.pushState(window.history.state, '', SHOP_STEP_HASHES[next] || `${pathname}${search}`);
    }
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const startShopping = async () => {
    setNotice(undefined);
    if (await session.start()) go(ShopStepEnum.Shopping);
    else setError(t('startFailed'));
  };
  const saveAsList = () =>
    openModal(ModalTypeEnum.RenameList, {
      name: t('savedListName'),
      isNew: true,
      onSave: async (name) => {
        try {
          await session.saveAsList(name);
          setNotice(t('savedAsList', { name }));
        } catch {
          setError(t('saveAsListFailed'));
        }
      },
    });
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
    setIsEndAsked(false);
    setNotice(t(session.mode === 'trip' ? 'finishedTrip' : 'finished'));
    go(ShopStepEnum.Products);
  };

  const cancelTrip = async () => {
    await session.cancel();
    setIsEndAsked(false);
    setNotice(t('cancelledTrip'));
    go(ShopStepEnum.Products);
  };

  // Undo stays a few seconds, then the finish is final
  useEffect(() => {
    if (!session.canUndoFinish) return;
    const timer = setTimeout(session.forgetFinish, SHOP_UNDO_MS);
    return () => clearTimeout(timer);
  }, [session.canUndoFinish]); // eslint-disable-line react-hooks/exhaustive-deps

  // the step: from the address, else Shopping when a trip is under way;
  // a step that can't be open yet falls back to the first
  useEffect(() => {
    if (!session.isReady || step !== undefined) return;
    const fromHash = (Object.entries(SHOP_STEP_HASHES).find(([, hash]) => hash && hash === window.location.hash)?.[0]);
    const wanted = fromHash !== undefined ? (Number(fromHash) as ShopStepEnum) : session.mode === 'trip' ? ShopStepEnum.Shopping : ShopStepEnum.Products;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStep(
      wanted === ShopStepEnum.Shopping && !canShop
        ? ShopStepEnum.Products
        : wanted === ShopStepEnum.Where && session.items.length === 0
          ? ShopStepEnum.Products
          : wanted,
    );
  }, [session.isReady, session.mode, session.items.length, canShop, step]);

  // Back and Forward: the step from the address
  useEffect(() => {
    const onPop = () => {
      const hash = window.location.hash;
      const found = Object.entries(SHOP_STEP_HASHES).find(([, h]) => h && h === hash)?.[0];
      setStep(found !== undefined ? (Number(found) as ShopStepEnum) : ShopStepEnum.Products);
      setError(undefined);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // ?list=<id> (a list's "Shop now"): that list alone, on the first step
  useEffect(() => {
    if (!session.isReady) return;
    const params = new URLSearchParams(window.location.search);
    const listId = params.get(SHOP_LIST_PARAM);
    if (!listId) return;
    params.delete(SHOP_LIST_PARAM);
    const query = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    // always the first step; a trip under way on other lists is never
    // dropped silently: its added products, quantities and ticks would go
    /* eslint-disable react-hooks/set-state-in-effect */
    setStep(ShopStepEnum.Products);
    if (session.mode === 'draft') session.pickOnly(listId);
    else if (session.mode === 'trip') {
      const picked = session.sources.filter((s) => s.isPicked);
      const isSameList = picked.length === 1 && picked[0].id === listId;
      if (isSameList) return;
      setPendingList(listId);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [session.isReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // the store tab picked before a reload, once the options are back
  useEffect(() => {
    if (restoredTab.current || plan.tabs.length === 0) return;
    restoredTab.current = true;
    const saved = LocalStorageService.get(SHOP_TAB_STORAGE_KEY);
    if (saved && saved !== plan.selectedTab && plan.tabs.some((tab) => tab.id === saved)) plan.selectTab(saved);
  }, [plan.tabs, plan.selectedTab, plan]);

  if (isResolvingAuth || (!session.isReady && !isLoadFailed)) {
    return (
      <section className="mx-auto w-full max-w-4xl px-4 pt-4 pb-16 sm:px-6">
        <Skeleton className="h-10 w-48 rounded-card" />
        <Skeleton className="mt-4 h-96 rounded-card" />
      </section>
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 pt-4 pb-16 sm:px-6 sm:pt-6">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="shrink-0 text-xl font-semibold tracking-tight sm:text-2xl">{t('title')}</h1>
          <div className="flex min-w-0 items-center gap-1">
            <ShopLocationBar shop={shop} budget={session.budget} onBudget={session.setBudget} className="border border-line bg-surface" />
            <SaveStatusIcon isProblemOnly />
            {session.canCancel && !isEndAsked ? (
              <button
                type="button"
                disabled={session.isBusy}
                onClick={() => setIsEndAsked(true)}
                aria-label={t('cancelTrip')}
                title={t('cancelTrip')}
                className="flex size-10 shrink-0 items-center justify-center rounded-control text-slate hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-teal disabled:opacity-50"
              >
                <XMarkIcon aria-hidden className="size-5" />
              </button>
            ) : null}
          </div>
        </div>
        {session.mode === 'guest' && SIGNUP_ENABLED && !isAuthenticated ? (
          <p className="mt-1 text-sm text-slate">
            {t.rich('guestHint', {
              login: (chunks) => (
                <Link href={authHref('/login', '/shop')} className="font-medium text-teal hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        ) : null}
      </div>
      {isEndAsked && session.canCancel ? <EndShoppingCard onEnd={cancelTrip} onKeep={() => setIsEndAsked(false)} /> : null}
      <ListStatus isSaveStateHidden />
      {isLoadFailed ? <ListsLoadFailed onRetry={retryLoad} /> : null}


      <Stepper
        label={t('stepsLabel')}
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
          {
            label: t('stepShopping'),
            isDisabled: !canShop && (session.mode !== 'draft' || isStartDisabled),
          },
        ]}
      />

      {pendingList ? (
        <div className="flex flex-wrap items-center gap-2 rounded-control bg-amber-soft px-3 py-2 text-sm text-foreground">
          <span className="min-w-0 flex-1">{t('pendingList', { name: pendingName ?? '' })}</span>
          <button type="button" onClick={() => void switchToPending()} className="rounded-control px-2 py-1 font-medium text-teal hover:bg-teal-soft">
            {t('pendingSwitch')}
          </button>
          <button type="button" onClick={() => setPendingList(undefined)} className="rounded-control px-2 py-1 text-slate hover:text-foreground">
            {t('pendingKeep')}
          </button>
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-control bg-teal-soft px-3 py-2 text-sm text-foreground">
          <span className="min-w-0 flex-1">{notice}</span>
          {session.canUndoFinish ? (
            <button
              type="button"
              disabled={session.isBusy}
              onClick={() => void undoFinish()}
              className="rounded-control px-2 py-1 font-semibold text-teal underline underline-offset-2 disabled:opacity-50"
            >
              {t('undo')}
            </button>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-foreground">
          {error}
        </p>
      ) : null}

      {open === ShopStepEnum.Products ? (
        <ShopProductsStep
          session={session}
          shop={shop}
          priceOf={priceOf}
          isPriceLoading={prices.isLoading}
          favourites={session.mode === 'guest' ? favourites : []}
          onStart={() => void startShopping()}
          onOptions={() => go(ShopStepEnum.Where)}
          startLabel={startLabel}
          isStartDisabled={isStartDisabled}
          onSaveAsList={session.mode === 'guest' ? undefined : saveAsList}
        />
      ) : open === ShopStepEnum.Where ? (
        <ShopWhereStep
          shop={shop}
          budget={session.budget}
          onStart={() => void startShopping()}
          startLabel={startLabel}
          isStartDisabled={isStartDisabled}
        />
      ) : (
        <ShopTripStep
          session={session}
          shop={shop}
          priceOf={priceOf}
          isPriceLoading={prices.isLoading}
          onFinished={onFinished}
          onCancel={() => void cancelTrip().catch(() => setError(t('cancelFailed')))}
          onSaveAsList={session.mode === 'guest' ? undefined : saveAsList}
        />
      )}
    </section>
  );
};
