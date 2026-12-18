import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import {
  useSetNotifyMutation,
  useToggleFollowMutation,
  useWatchlistIdsQuery,
  useWatchlistQuietQuery,
} from '@/api/queries/watchlist/watchlist.queries';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useAuth } from '@/context/auth/useAuth.hook';
import { usePush } from '@/context/push/usePush.hook';
import type { IProductActionsProps } from './product-actions.types';

export const ProductActions = (props: IProductActionsProps) => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <SignedInActions {...props} /> : null;
};

const SignedInActions = ({ goldProductId, name, inline, details }: IProductActionsProps) => {
  const [open, setOpen] = useState(false);
  const t = useTranslations('ProductActions');
  const common = useTranslations('Common');
  const { askOnce } = usePush();
  const { has, toggle, isSaved } = useShoppingList();
  const inBasket = isSaved && has(goldProductId);
  const basketLabel = t(inBasket ? 'basketRemove' : 'basketAdd');
  const toggleBasket = () =>
    toggle({ id: goldProductId, name: details?.name ?? name, nameEn: details?.nameEn, imageUrl: details?.imageUrl });
  const ids = useWatchlistIdsQuery(true);
  const saved = ids.data?.includes(goldProductId) ?? false;
  const quiet = useWatchlistQuietQuery(saved);
  const follow = useToggleFollowMutation();
  const notify = useSetNotifyMutation();
  const enabled =
    saved &&
    (follow.isPending && follow.variables.follow
      ? follow.variables.notify === true
      : !!quiet.data && !quiet.data.includes(goldProductId));
  const status = [t('actions', { name }), saved && t('favourite'), inBasket && t('inBasket'), enabled && t('alertsOn')]
    .filter(Boolean)
    .join(' · ');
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
  const badge = 'absolute h-4 w-4 items-center justify-center rounded-full bg-surface';
  const actions = (
    <View className="gap-2">
      <View className={inline ? 'flex-row items-center gap-2' : 'gap-2'}>
        {!inline && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: inBasket, disabled: !isSaved }}
            disabled={!isSaved}
            onPress={toggleBasket}
            className="min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3"
          >
            <AppIcon name={AppIconEnum.Basket} token="teal" size={20} />
            <Text className="shrink text-sm font-medium text-foreground">{basketLabel}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label + ' · ' + name}
          accessibilityState={{ selected: saved }}
          disabled={busy || !ids.data}
          onPress={() => follow.mutate({ goldProductId, follow: !saved, notify: false })}
          className={`min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3 ${inline ? 'flex-1 justify-center' : ''}`}
        >
          <AppIcon
            name={saved ? AppIconEnum.HeartSolid : AppIconEnum.Heart}
            token={saved ? 'teal' : 'foreground'}
            size={20}
          />
          <Text className="shrink text-sm font-medium text-foreground">{label}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={bellLabel + ' · ' + name}
          accessibilityState={{ checked: enabled }}
          disabled={busy || !ids.data || (saved && !quiet.data)}
          onPress={toggleAlerts}
          className={`min-h-12 flex-row items-center gap-2 rounded-xl border border-line px-3 py-3 ${inline ? 'flex-1 justify-center' : ''}`}
        >
          <AppIcon
            name={enabled ? AppIconEnum.Bell : AppIconEnum.BellSlash}
            token={enabled ? 'teal' : 'foreground'}
            size={20}
          />
          <Text className="shrink text-sm font-medium text-foreground">{bellLabel}</Text>
        </Pressable>
      </View>
      {(follow.isError || notify.isError || ids.isError || (saved && quiet.isError)) && (
        <Text accessibilityRole="alert" className="text-danger">
          {t('error')}
        </Text>
      )}
    </View>
  );
  if (inline) return actions;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status}
        accessibilityState={{ expanded: open }}
        hitSlop={3}
        onPress={() => setOpen(true)}
        className="h-10 w-10 items-center justify-center rounded-full border border-line bg-surface"
      >
        <AppIcon name={AppIconEnum.More} token="foreground" size={20} />
        {inBasket && (
          <View pointerEvents="none" className={badge + ' -left-0.5 -top-0.5'}>
            <AppIcon name={AppIconEnum.Check} token="teal" size={14} />
          </View>
        )}
        {saved && (
          <View pointerEvents="none" className={badge + ' -right-0.5 -top-0.5'}>
            <AppIcon name={AppIconEnum.HeartSolid} token="teal" size={14} />
          </View>
        )}
        {enabled && (
          <View pointerEvents="none" className={badge + ' -bottom-1 left-1/2 -ml-2'}>
            <AppIcon name={AppIconEnum.Bell} token="teal" size={14} />
          </View>
        )}
      </Pressable>
      {open && (
        <Modal transparent animationType="fade" visible onRequestClose={() => setOpen(false)}>
          <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <Pressable accessible={false} className="flex-1" onPress={() => setOpen(false)} />
            <SafeAreaView edges={['bottom']} className="gap-4 rounded-t-3xl bg-surface p-5">
              <View className="flex-row items-center gap-4">
                <Text
                  accessibilityRole="header"
                  numberOfLines={2}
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
    </>
  );
};
