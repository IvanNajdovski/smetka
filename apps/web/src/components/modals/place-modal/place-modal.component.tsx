'use client';

import { lazy, Suspense, useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle, Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { MapPinIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@smetka/ui';

import { SHOP_MAX_KM_OPTIONS } from '@/components/layouts/shop-plan-panel/shop-plan-panel.constants';
import { TownList } from '@/components/lists/town-list/town-list.component';
import { LivePlaceServices, LivePlaceStatusEnum } from '@/utils/services/live-place.services';

import type { IPlaceModalProps } from './place-modal.types';

// the map library loads only when its tab is opened
const PlaceMap = lazy(() => import('@/components/maps/place-map/place-map.component').then((m) => ({ default: m.PlaceMap })));

const TABS = ['tabCurrent', 'tabMap', 'tabTown'] as const;
const CURRENT = 0;

// "Your location", the app's three tabs: near me, on the map, or a town.
// Opens on the tab of the place saved. Near me asks the browser at once; the
// map waits for Confirm, a town for a click. A choice is handed to the caller,
// which saves it and closes. `manual`: arrow keys move between the tabs
// without opening them (Near me would set the place).
export const PlaceModal = ({ place, onChange, maxKm, onMaxKm, onClose }: IPlaceModalProps) => {
  const t = useTranslations('YourLocation');
  const town = place && 'town' in place ? place.town : undefined;
  const isCurrent = !!place && 'lat' in place && place.label === 'gps';
  const [tab, setTab] = useState(town ? 2 : place && !isCurrent ? 1 : CURRENT);
  const [locating, setLocating] = useState<'idle' | 'locating' | 'denied' | 'notFound'>('idle');

  const locate = async () => {
    setLocating('locating');
    const { status, point } = await LivePlaceServices.refresh();
    if (!point) return setLocating(status === LivePlaceStatusEnum.Denied ? 'denied' : 'notFound');
    // asked for now: a trip under way moves here too
    LivePlaceServices.hold(point);
    onChange({ ...point, label: 'gps' });
  };
  const openTab = (next: number) => {
    setTab(next);
    setLocating('idle');
    if (next === CURRENT) void locate();
  };

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-ink/50" />
      <div className="fixed inset-0 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <DialogPanel className="flex h-[40rem] max-h-[90dvh] w-full max-w-lg flex-col rounded-t-card border border-line bg-surface shadow-xl sm:rounded-card">
          <div className="flex items-center justify-between gap-3 p-5 pb-3">
            <DialogTitle className="text-lg font-semibold tracking-tight">{t('title')}</DialogTitle>
            <button
              type="button"
              onClick={onClose}
              className="rounded-control px-2 py-1 text-sm font-medium text-teal hover:bg-teal-soft focus-visible:outline-2 focus-visible:outline-teal"
            >
              {t('close')}
            </button>
          </div>
          <TabGroup manual selectedIndex={tab} onChange={openTab} className="flex min-h-0 flex-1 flex-col">
            <TabList className="mx-5 grid grid-cols-3 rounded-control border border-line bg-background p-1">
              {TABS.map((label) => (
                <Tab
                  key={label}
                  disabled={locating === 'locating'}
                  className="rounded-control px-2 py-2 text-sm font-semibold text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-teal data-selected:bg-teal data-selected:text-paper"
                >
                  {t(label)}
                </Tab>
              ))}
            </TabList>
            {/* a town shows all its stores */}
            {tab === 2 ? null : (
              <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
                <span className="text-sm font-medium">{t('distance')}</span>
                <div role="radiogroup" aria-label={t('distance')} className="flex gap-1.5">
                  {SHOP_MAX_KM_OPTIONS.map((km) => (
                    <button
                      key={km}
                      type="button"
                      role="radio"
                      aria-checked={km === maxKm}
                      onClick={() => onMaxKm(km)}
                      className={`rounded-control border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal ${km === maxKm ? 'border-teal bg-teal-soft text-teal' : 'border-line text-foreground hover:bg-background'}`}
                    >
                      {t('km', { km: String(km) })}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <TabPanels className="min-h-0 flex-1 overflow-y-auto p-5">
              <TabPanel className="flex flex-col items-center gap-3 pt-6 text-center">
                <MapPinIcon aria-hidden className="size-12 text-teal" />
                <p className="text-lg font-semibold">{t('currentTitle')}</p>
                <p className="text-sm text-slate">{t(isCurrent ? 'currentOn' : 'currentText')}</p>
                {locating === 'denied' || locating === 'notFound' ? (
                  <p role="alert" className="rounded-card bg-amber-soft p-3 text-sm text-foreground">
                    {t(locating)}
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={locating === 'locating'}
                  onClick={() => void locate()}
                  className="mt-2 w-full rounded-control bg-teal px-4 py-2.5 text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {t(locating === 'locating' ? 'locating' : isCurrent ? 'refresh' : 'use')}
                </button>
              </TabPanel>
              <TabPanel>
                <Suspense fallback={<Skeleton className="h-80 rounded-card" />}>
                  <PlaceMap
                    start={place && 'lat' in place ? { lat: place.lat, lng: place.lng } : undefined}
                    maxKm={maxKm}
                    onConfirm={onChange}
                  />
                </Suspense>
              </TabPanel>
              <TabPanel>
                <TownList town={town} onPick={(name) => onChange({ town: name })} />
              </TabPanel>
            </TabPanels>
          </TabGroup>
        </DialogPanel>
      </div>
    </Dialog>
  );
};
