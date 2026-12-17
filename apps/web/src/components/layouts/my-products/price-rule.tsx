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
  const [only, setOnly] = useState(false);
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
    enabled: !!chain && mode !== 'default',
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
          setOnly(rule?.availability?.only ?? false);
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
        className="m-auto w-96 max-w-[94vw] rounded-card bg-surface p-5 text-foreground backdrop:bg-black/40"
        aria-label={t('alerts')}
      >
        <form
          key={JSON.stringify(rule)}
          className="flex flex-col gap-3 text-sm [&_select]:w-full [&_select]:rounded-control [&_select]:border [&_select]:border-line [&_select]:bg-surface [&_select]:p-2"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            save.mutate({
              availability: availability ? { chain: market, stores: specific ? branches : [], only } : null,
              target:
                availability && only
                  ? (rule?.target ?? null)
                  : mode === 'default'
                    ? null
                    : mode === 'drop'
                      ? 0
                      : Number(data.get('target')),
              store: availability && only ? (rule?.store ?? null) : String(data.get('store') ?? '') || null,
              chain: availability && only ? (rule?.chain ?? null) : String(data.get('chain') ?? '') || null,
              weekly: availability && only ? (rule?.weekly ?? false) : data.get('period') === 'weekly',
            });
          }}
        >
          <strong>{name}</strong>
          <p>{t('mobile')}</p>
          {settings.isError || save.isError ? <p role="alert">{t('error')}</p> : null}
          {settings.data && (
            <>
              <label className="flex gap-2 items-center font-medium">
                <input
                  type="checkbox"
                  checked={availability}
                  onChange={(e) => setAvailability(e.target.checked)}
                />
                {t('available')}
              </label>
              {availability && (
                <fieldset className="flex flex-col gap-2 rounded-control border border-line p-3">
                  <p className="text-xs text-slate">{t('feed')}</p>
                  <select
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
                  {market && (
                    <>
                      <select
                        aria-label={t('scope')}
                        value={specific ? 'some' : 'all'}
                        onChange={(e) => setSpecific(e.target.value === 'some')}
                      >
                        <option value="all">{t('whole')}</option>
                        <option value="some">{t('some')}</option>
                      </select>
                      {specific && (
                        <>
                          <input
                            type="search"
                            className="rounded-control border border-line p-2"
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
                                <label key={s.id} className="flex items-center gap-2 py-2">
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
                          <span className="text-xs text-teal">{t('selected', { count: branches.length })}</span>
                        </>
                      )}
                    </>
                  )}
                  <label className="flex gap-2 items-center">
                    <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
                    {t('only')}
                  </label>
                </fieldset>
              )}
              <fieldset hidden={availability && only} className="space-y-2">
                <legend className="font-medium">{t('prices')}</legend>
                <select aria-label={t('alerts')} value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="default">{t('default')}</option>
                  <option value="drop">{t('drop')}</option>
                  <option value="target">{t('target')}</option>
                </select>
                {mode === 'target' && (
                  <input
                    required={!(availability && only)}
                    name="target"
                    type="number"
                    min="1"
                    max="10000000"
                    defaultValue={rule?.target || ''}
                    aria-label={t('target')}
                    placeholder="MKD"
                  />
                )}
                {mode !== 'default' && (
                  <>
                    <select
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
                    <select
                      name="period"
                      aria-label={t('period')}
                      defaultValue={rule?.weekly ? 'weekly' : 'daily'}
                    >
                      <option value="daily">{t('daily')}</option>
                      <option value="weekly">{t('weekly')}</option>
                    </select>
                  </>
                )}
              </fieldset>
              <button
                disabled={
                  settings.isFetching ||
                  (availability &&
                    (!market ||
                      (specific &&
                        (!branches.length ||
                          !locations.data ||
                          branches.some((id) => !locations.data?.some((s) => s.id === id)))))) ||
                  save.isPending ||
                  (!(availability && only) && mode !== 'default' && !!chain && !stores.data)
                }
                className="rounded-control bg-teal p-2 text-white"
              >
                {t('save')}
              </button>
            </>
          )}
          <button type="button" onClick={() => dialog.current?.close()}>
            {t('cancel')}
          </button>
        </form>
      </dialog>
    </>
  );
}
