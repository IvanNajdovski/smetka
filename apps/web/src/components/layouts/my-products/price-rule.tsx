import { BellIcon, MapPinIcon, ArrowTrendingDownIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { AlertSwitch } from '../notifications/alert-switch';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { apiClient } from '@/api/api-client';
import { useAuth } from '@/context/auth/useAuth.hook';

type Rule = {
  availability: { chain: string; stores: string[]; only: boolean } | null;
  store: string | null;
  target: number | null;
  chain: string | null;
  weekly: boolean;
};
type Settings = { rules: (Rule & { id: string })[]; chains: { id: string; name: string }[] };

export function PriceRule({ id, name }: { id: string; name: string }) {
  const t = useTranslations('Savings');
  const dialog = useRef<HTMLDialogElement>(null);
  const { user } = useAuth();
  const key = ['watchlist', 'rules', user?.id];
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: key,
    queryFn: () => apiClient.get<Settings>('/savings/rules'),
    staleTime: 60000,
    enabled: !!user,
  });
  const rule = settings.data?.rules.find((r) => r.id === id);
  const [mode, setMode] = useState('default');
  const [chain, setChain] = useState('');
  const [availability, setAvailability] = useState(false);
  const [prices, setPrices] = useState(true);
  const [market, setMarket] = useState('');
  const [specific, setSpecific] = useState(false);
  const [branches, setBranches] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const locations = useQuery({
    queryKey: ['alert-stores', market],
    queryFn: () => apiClient.get<{ id: string; name: string }[]>('/savings/stores/' + market),
    enabled: availability && specific && !!market,
    staleTime: 300000,
  });
  const stores = useQuery({
    queryKey: ['alert-stores', chain],
    queryFn: () => apiClient.get<{ id: string; name: string }[]>('/savings/stores/' + chain),
    enabled: prices && !!chain && mode !== 'default',
    staleTime: 300000,
  });
  const save = useMutation({
    mutationFn: (body: Rule) => apiClient.patch('/savings/rules/' + id, body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      dialog.current?.close();
    },
  });
  return (
    <>
      <button
        type="button"
        className="p-1 text-xs font-medium text-teal underline"
        onClick={() => {
          setChain(rule?.chain ?? '');
          dialog.current?.querySelector('form')?.reset();
          setAvailability(!!rule?.availability);
          setPrices(!rule?.availability?.only);
          setMarket(rule?.availability?.chain ?? '');
          setSpecific(!!rule?.availability?.stores.length);
          setBranches(rule?.availability?.stores ?? []);
          setSearch('');
          setMode(rule?.target == null ? 'default' : rule.target ? 'target' : 'drop');
          save.reset();
          dialog.current?.showModal();
        }}
      >
        {t('alerts')}
      </button>
      <dialog
        ref={dialog}
        className="m-auto max-h-[94dvh] w-[48rem] max-w-[96vw] overflow-hidden rounded-2xl bg-background text-foreground shadow-xl backdrop:bg-black/40"
        aria-label={t('alerts')}
      >
        <form
          key={JSON.stringify(rule)}
          className="flex max-h-[94dvh] flex-col text-sm [&_input]:accent-teal [&_select]:w-full [&_select]:rounded-control [&_select]:border [&_select]:border-line [&_select]:bg-surface [&_select]:p-2 [&_select]:text-foreground"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            save.mutate({
              availability: availability
                ? { chain: market, stores: specific ? branches : [], only: !prices }
                : null,
              target: !prices
                ? (rule?.target ?? null)
                : mode === 'default'
                  ? null
                  : mode === 'drop'
                    ? 0
                    : Number(data.get('target')),
              store: !prices ? (rule?.store ?? null) : String(data.get('store') ?? '') || null,
              chain: !prices ? (rule?.chain ?? null) : String(data.get('chain') ?? '') || null,
              weekly: !prices ? (rule?.weekly ?? false) : data.get('period') === 'weekly',
            });
          }}
        >
          <header className="flex shrink-0 items-center gap-3 bg-surface p-4 sm:px-6">
            <span className="rounded-xl bg-teal-soft p-2 text-teal">
              <BellIcon className="size-5" />
            </span>
            <div className="flex-1">
              <p className="mb-1 text-xs text-slate">{t('alerts')}</p>
              <h2 className="text-base font-semibold">{name}</h2>
            </div>
            <button
              type="button"
              aria-label={t('cancel')}
              onClick={() => dialog.current?.close()}
              className="rounded-full p-1 text-slate hover:bg-teal-soft"
            >
              <XMarkIcon className="size-5" />
            </button>
          </header>
          {settings.isError || save.isError ? (
            <p role="alert" className="px-4 py-2 text-danger">
              {t('error')}
            </p>
          ) : null}
          {settings.data && (
            <>
              <div className="grid shrink-0 gap-2 border-b border-line bg-surface px-4 pb-4 sm:grid-cols-2 sm:gap-4 sm:px-6">
                {[
                  { label: t('available'), Icon: MapPinIcon, checked: availability, change: setAvailability },
                  { label: t('prices'), Icon: ArrowTrendingDownIcon, checked: prices, change: setPrices },
                ].map(({ label, Icon, checked, change }) => (
                  <label
                    key={label}
                    className={
                      'flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 sm:py-3 ' +
                      (checked ? 'border-teal/50 bg-teal-soft text-teal' : 'border-line text-slate')
                    }
                  >
                    <Icon aria-hidden className="size-5 shrink-0" />
                    <span className="flex-1 font-semibold">{label}</span>
                    <AlertSwitch label={label} checked={checked} onChange={change} />
                  </label>
                ))}
              </div>
              <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:px-6 sm:py-5">
                <div className={'grid items-start gap-4 ' + (availability && prices ? 'md:grid-cols-2' : '')}>
                  {!availability && !prices && (
                    <p role="status" className="py-3 text-center text-slate">
                      {t('chooseType')}
                    </p>
                  )}
                  {availability && (
                    <fieldset className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
                      <h3 className="font-semibold">{t('scope')}</h3>
                      <label className="text-xs font-medium text-slate">
                        {t('choose')}
                        <select
                          className="mt-1 text-sm"
                          required
                          aria-label={t('choose')}
                          value={market}
                          onChange={(e) => {
                            setMarket(e.target.value);
                            setBranches([]);
                            setSearch('');
                          }}
                        >
                          <option value="">{t('choose')}</option>
                          {settings.data.chains.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {market && (
                        <>
                          <div
                            className="grid grid-cols-2 gap-1 rounded-xl bg-background p-1"
                            role="group"
                            aria-label={t('scope')}
                          >
                            {(['entire', 'specific'] as const).map((value) => (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={specific === (value === 'specific')}
                                className="rounded-lg p-2 text-xs font-medium text-slate aria-pressed:bg-teal aria-pressed:text-white"
                                onClick={() => setSpecific(value === 'specific')}
                              >
                                {t(value)}
                              </button>
                            ))}
                          </div>
                          {specific && (
                            <>
                              <input
                                type="search"
                                className="rounded-control border border-line bg-surface p-2"
                                placeholder={t('find')}
                                aria-label={t('find')}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                              />
                              <div className="max-h-40 overflow-y-auto">
                                {locations.isError && <p role="alert">{t('error')}</p>}
                                {locations.data?.length === 0 && <p>{t('none')}</p>}
                                {locations.data
                                  ?.filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()))
                                  .map((s) => (
                                    <label
                                      key={s.id}
                                      className="flex cursor-pointer items-center gap-2 rounded-lg p-2 has-checked:bg-teal-soft"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={branches.includes(s.id)}
                                        onChange={(e) =>
                                          setBranches(
                                            e.target.checked
                                              ? [...branches, s.id]
                                              : branches.filter((b) => b !== s.id),
                                          )
                                        }
                                      />
                                      {s.name}
                                    </label>
                                  ))}
                              </div>
                              <span className="text-xs text-teal">
                                {t('selected', { count: branches.length })}
                              </span>
                            </>
                          )}
                        </>
                      )}
                      <p className="text-xs leading-relaxed text-slate">{t('feed')}</p>
                    </fieldset>
                  )}
                  <fieldset
                    hidden={!prices}
                    disabled={!prices}
                    className="min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4"
                  >
                    <h3 className="font-semibold">{t('priceCondition')}</h3>
                    <label className="block text-xs font-medium text-slate">
                      {t('trigger')}
                      <select
                        className="mt-1 text-sm"
                        aria-label={t('trigger')}
                        value={mode}
                        onChange={(e) => setMode(e.target.value)}
                      >
                        <option value="default">{t('default')}</option>
                        <option value="drop">{t('drop')}</option>
                        <option value="target">{t('target')}</option>
                      </select>
                    </label>
                    {mode === 'target' && (
                      <label className="block text-xs font-medium">
                        {t('targetAmount')}
                        <input
                          className="mt-1 w-full text-sm rounded-control border border-line bg-surface p-2"
                          required
                          name="target"
                          type="number"
                          min="1"
                          max="10000000"
                          defaultValue={rule?.target || ''}
                          aria-label={t('targetAmount')}
                          placeholder="MKD"
                        />
                      </label>
                    )}
                    {mode !== 'default' && (
                      <>
                        <label className="block text-xs font-medium">
                          {t('choose')}
                          <select
                            className="mt-1 text-sm"
                            name="chain"
                            aria-label={t('all')}
                            value={chain}
                            onChange={(e) => setChain(e.target.value)}
                          >
                            <option value="">{t('all')}</option>
                            {settings.data.chains.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        {chain && stores.isError && <p role="alert">{t('error')}</p>}
                        {chain && stores.data && (
                          <select
                            key={chain}
                            name="store"
                            aria-label={t('branches')}
                            defaultValue={rule?.chain === chain ? (rule.store ?? '') : ''}
                          >
                            <option value="">{t('branches')}</option>
                            {stores.data.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <label className="block text-xs font-medium">
                          {t('period')}
                          <select
                            className="mt-1 text-sm"
                            name="period"
                            aria-label={t('period')}
                            defaultValue={rule?.weekly ? 'weekly' : 'daily'}
                          >
                            <option value="daily">{t('daily')}</option>
                            <option value="weekly">{t('weekly')}</option>
                          </select>
                        </label>
                      </>
                    )}
                  </fieldset>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-3 border-t border-line bg-surface px-4 py-3 sm:px-6">
                <button type="button" className="px-3 py-2 text-slate" onClick={() => dialog.current?.close()}>
                  {t('cancel')}
                </button>
                <button
                  disabled={
                    (!availability && !prices) ||
                    settings.isFetching ||
                    (availability &&
                      (!market ||
                        (specific &&
                          (!branches.length ||
                            !locations.data ||
                            branches.some((id) => !locations.data?.some((s) => s.id === id)))))) ||
                    save.isPending ||
                    (prices && mode !== 'default' && !!chain && !stores.data)
                  }
                  className="rounded-control bg-teal px-6 py-2 font-medium text-white disabled:opacity-50"
                >
                  {t('save')}
                </button>
              </div>
            </>
          )}
        </form>
      </dialog>
    </>
  );
}
