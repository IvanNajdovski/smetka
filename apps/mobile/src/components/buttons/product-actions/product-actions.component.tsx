import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import {
  useSetNotifyMutation,
  useToggleFollowMutation,
  useWatchlistIdsQuery,
  useWatchlistQuietQuery,
} from '@/api/queries/watchlist/watchlist.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { usePush } from '@/context/push/usePush.hook';
import { useGuestFavourites } from '@/hooks/use-guest-favourites/use-guest-favourites.hook';
import type { IProductActionsProps } from './product-actions.types';

export const ProductActions = ({ children, marks = 'above', goldProductId, name, details }: IProductActionsProps) => {
  const auth = useAuth();
  const signedIn = auth.isAuthenticated;
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState<string>();
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(undefined), 2500);
    return () => clearTimeout(timer);
  }, [hint]);
  const t = useTranslations('ProductActions');
  const common = useTranslations('Common');
  const { askOnce } = usePush();
  const guest = useGuestFavourites();
  const { has, toggle, isSaved, isHydrated, lists, currentListId } = useShoppingList();
  const ready = auth.isHydrated && isHydrated && (auth.accessToken ? signedIn && isSaved : !isSaved);
  const onList = ready && has(goldProductId);
  const listLabel = t(onList ? 'listRemove' : 'listAdd');
  const toggleList = () =>
    toggle({ id: goldProductId, name: details?.name ?? name, nameEn: details?.nameEn, imageUrl: details?.imageUrl });
  const ids = useWatchlistIdsQuery(signedIn);
  // signed out, the heart keeps the product on the phone (Shopping adds them in one tap)
  const isGuestFavourite = !signedIn && guest.has(goldProductId);
  const saved = signedIn && !!ids.data?.includes(goldProductId);
  const quiet = useWatchlistQuietQuery(saved);
  const follow = useToggleFollowMutation();
  const notify = useSetNotifyMutation();
  const enabled =
    saved &&
    (follow.isPending && follow.variables.follow
      ? follow.variables.notify === true
      : !!quiet.data && !quiet.data.includes(goldProductId));
  const list = onList ? lists.find((entry) => entry.id === currentListId)?.name : undefined;
  const indicators = [
    { key: 'list', active: onList, label: list ? t('addedTo', { list }) : t('onList'), icon: AppIconEnum.Check },
    { key: 'favourite', active: saved || isGuestFavourite, label: t('favourite'), icon: AppIconEnum.HeartSolid },
    { key: 'notifications', active: enabled, label: t('alertsOn'), icon: AppIconEnum.Bell },
  ].filter(({ active }) => active);
  const status = [t('actions', { name }), ...indicators.map(({ label }) => label)].join(' · ');

  // not known whether it's followed (or its bell on): the buttons stay off, or
  // a tap could undo what's saved
  const isUnknown = !ids.data || (saved && !quiet.data);
  const isLoadFailed = isUnknown && (ids.isError || quiet.isError);
  const retryLoad = () => {
    if (!ids.data) void ids.refetch();
    if (saved && !quiet.data) void quiet.refetch();
  };
  const busy = follow.isPending || notify.isPending;
  const label = t(saved ? 'remove' : 'add');
  const bellLabel = t(!saved ? 'both' : enabled ? 'disable' : 'enable');
  const toggleAlerts = () => {
    const onSuccess = () => {
      if (!enabled) void askOnce();
    };
    if (saved) notify.mutate({ goldProductId, notify: !enabled }, { onSuccess });
    else follow.mutate({ goldProductId, follow: true, notify: true }, { onSuccess });
  };
  const actions = (
    <View className="gap-2">
      {signedIn ? (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: onList, disabled: !ready }}
        disabled={!ready}
        onPress={toggleList}
        className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3"
      >
        <AppIcon name={AppIconEnum.Basket} token="teal" size={20} />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
          className="shrink text-sm font-medium text-foreground"
        >
          {listLabel}
        </Text>
      </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(isGuestFavourite ? 'remove' : 'add') + ' · ' + name}
          accessibilityState={{ selected: isGuestFavourite }}
          onPress={() =>
            void guest.toggle({
              id: goldProductId,
              name: details?.name ?? name,
              nameEn: details?.nameEn,
              imageUrl: details?.imageUrl,
            })
          }
          className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3"
        >
          <AppIcon
            name={isGuestFavourite ? AppIconEnum.HeartSolid : AppIconEnum.Heart}
            token={isGuestFavourite ? 'teal' : 'foreground'}
            size={20}
          />
          <Text numberOfLines={1} className="shrink text-sm font-medium text-foreground">
            {t(isGuestFavourite ? 'remove' : 'add')}
          </Text>
        </Pressable>
      )}
      {signedIn && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label + ' · ' + name}
            accessibilityState={{ selected: saved, disabled: busy || !ids.data }}
            disabled={busy || !ids.data}
            onPress={() => follow.mutate({ goldProductId, follow: !saved, notify: false })}
            className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3"
          >
            <AppIcon
              name={saved ? AppIconEnum.HeartSolid : AppIconEnum.Heart}
              token={saved ? 'teal' : 'foreground'}
              size={20}
            />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              className="shrink text-sm font-medium text-foreground"
            >
              {label}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={bellLabel + ' · ' + name}
            accessibilityState={{ checked: enabled, disabled: busy || isUnknown }}
            disabled={busy || isUnknown}
            onPress={toggleAlerts}
            className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3"
          >
            <AppIcon
              name={enabled ? AppIconEnum.Bell : AppIconEnum.BellSlash}
              token={enabled ? 'teal' : 'foreground'}
              size={20}
            />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              className="shrink text-sm font-medium text-foreground"
            >
              {bellLabel}
            </Text>
          </Pressable>
          {isLoadFailed ? (
            <>
              <Text accessibilityRole="alert" className="text-danger">
                {t('loadError')}
              </Text>
              <ActionButton variant="secondary" label={t('retry')} onPress={retryLoad} />
            </>
          ) : follow.isError || notify.isError ? (
            <Text accessibilityRole="alert" className="text-danger">
              {t('error')}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
  const tooltip = indicators.find((entry) => entry.key === hint)?.label;
  const menu = (
    <View className={children ? 'absolute right-1 top-1 z-10' : 'shrink-0'}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status}
        accessibilityState={{ expanded: open }}
        hitSlop={3}
        onPress={() => {
          setHint(undefined);
          setOpen(true);
        }}
        className="h-10 w-10 items-center justify-center active:bg-teal-soft"
      >
        {/* on a tile it sits on the photo, whose plate stays light in dark mode */}
        <AppIcon name={AppIconEnum.More} token={children && marks === 'above' ? 'ink' : 'foreground'} size={20} />
      </Pressable>
      {open && (
        <Modal transparent animationType="fade" visible onRequestClose={() => setOpen(false)}>
          <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <Pressable accessible={false} className="flex-1" onPress={() => setOpen(false)} />
            <SafeAreaView edges={['bottom']} className="gap-4 rounded-t-card bg-surface p-5">
              <View className="flex-row items-center gap-4">
                <Text
                  accessibilityRole="header"
                  numberOfLines={1}
                  className="flex-1 text-lg font-semibold text-foreground"
                >
                  {name}
                </Text>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setOpen(false)}>
                  <Text className="text-teal">{common('close')}</Text>
                </Pressable>
              </View>
              {actions}
            </SafeAreaView>
          </View>
        </Modal>
      )}
    </View>
  );
  if (!children) return menu;
  return (
    <View>
      <View
        className={`z-20 h-6 flex-row items-center justify-end ${marks === 'above' ? 'pr-3' : 'absolute bottom-2 right-1'}`}
      >
        {indicators.map(({ key, label, icon }) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={label}
            className="h-6 w-6 items-center justify-center"
            onHoverIn={() => setHint(key)}
            onHoverOut={() => setHint(undefined)}
            onPress={() => setHint((current) => (current === key ? undefined : key))}
          >
            <AppIcon name={icon} token="teal" size={16} />
          </Pressable>
        ))}
        {tooltip && (
          <View
            pointerEvents="none"
            className={`absolute right-0 z-30 max-w-full rounded-lg bg-ink px-2.5 py-1.5 ${marks === 'above' ? 'top-full' : 'bottom-full'}`}
          >
            <Text className="text-xs font-medium text-paper">{tooltip}</Text>
          </View>
        )}
      </View>
      <View>
        {children}
        {menu}
      </View>
    </View>
  );
};
