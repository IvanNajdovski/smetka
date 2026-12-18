'use client';
import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { useState } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { useTranslations } from 'next-intl';
import { listIcon, snapshot } from '@smetka/api-client';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useRouter } from '@/i18n/navigation';
import { modes, useCombine } from './use-combine';

const chip =
  'rounded-card border border-line bg-surface px-3 py-2 text-sm text-foreground aria-pressed:border-teal aria-pressed:bg-teal-soft aria-pressed:text-teal';
const field = 'block w-full rounded-card border border-line bg-surface p-2 text-foreground';
function Editor({ close }: { close: () => void }) {
  const t = useTranslations('Organizer');
  const router = useRouter();
  const c = useCombine(t('shopping'), (id) => {
    close();
    router.push('/list/' + id);
  });
  const { saveState } = useShoppingList();
  return (
    <Dialog
      open
      onClose={() => {
        if (!c.busy) close();
      }}
      className="relative z-50"
    >
      <DialogBackdrop className="fixed inset-0 bg-black/50" />
      <div className="fixed inset-0 flex items-center justify-center p-3">
        <DialogPanel className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-card bg-surface shadow-xl">
          <DialogTitle className="flex items-center justify-between border-b border-line p-4 text-xl font-semibold">
            {t('choose')}
            <button aria-label="Close" onClick={close} disabled={c.busy}>
              ×
            </button>
          </DialogTitle>
          <div className="space-y-4 overflow-y-auto p-4">
            <div className="grid grid-cols-2 gap-2">
              {modes.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={chip}
                  aria-pressed={c.mode === mode}
                  onClick={() => c.changeMode(mode)}
                >
                  {t(mode)}
                </button>
              ))}
            </div>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="mb-2 text-sm font-semibold">{t('source')}</legend>
              {c.available.map((l) => (
                <button
                  key={l.id}
                  className={chip}
                  aria-pressed={c.ids.includes(l.id)}
                  onClick={() => c.toggleSource(l.id)}
                >
                  {c.ids.includes(l.id) ? '✓ ' : ''}
                  {listIcon(l)} {l.name} · {l.items.filter((i) => !i.checked).length}
                </button>
              ))}
            </fieldset>
            {c.split && (
              <>
                <fieldset>
                  <legend className="mb-1 text-sm font-semibold">{t('select')}</legend>
                  {c.source?.items.map((item) => (
                    <div key={item.id} className="flex items-center gap-2 border-b border-line py-2 text-sm">
                      <label className="flex flex-1 gap-2">
                        <input
                          type="checkbox"
                          checked={c.selected.includes(item.id)}
                          onChange={() => c.toggleLine(item.id)}
                        />
                        {item.name} × {item.qty}
                      </label>
                      <ProductActions details={item} goldProductId={item.id} name={item.name} />
                    </div>
                  ))}
                </fieldset>
                <label className="block text-sm">
                  {t('destination')}
                  <select
                    className={field}
                    value={c.destination ?? ''}
                    onChange={(e) => c.setDestination(e.target.value || undefined)}
                  >
                    <option value="">{t('newList')}</option>
                    {c.destinations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {listIcon(l)} {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {!c.destination && (
              <label className="block text-sm">
                {t('name')}
                <input className={field} maxLength={60} value={c.name} onChange={(e) => c.setName(e.target.value)} />
              </label>
            )}
            {!c.split && c.rows.length > 0 && (
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <b className="mr-auto text-sm">{t('quantities')}</b>
                  <button className={chip} onClick={c.sum}>
                    {t('sum')}
                  </button>
                  <button className={chip} onClick={c.highest}>
                    {t('highest')}
                  </button>
                </div>
                {c.rows.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm"
                  >
                    <label className="flex flex-1 items-center justify-between gap-2">
                      {row.name}
                      <input
                        type="number"
                        min={1}
                        max={99}
                        className="w-16 rounded-control border border-line bg-background p-1"
                        value={c.quantities[row.id] ?? row.qty}
                        onChange={(e) => c.quantity(row.id, Number(e.target.value))}
                      />
                    </label>
                    <ProductActions details={row} goldProductId={row.id} name={row.name} />
                  </div>
                ))}
              </div>
            )}
            {c.mode === 'trip' && <p className="text-sm text-slate">{t('hint')}</p>}
            {c.mode === 'merge' && (
              <label className="flex gap-2">
                <input type="checkbox" checked={c.archive} onChange={(e) => c.setArchive(e.target.checked)} />
                {t('archive')}
              </label>
            )}
          </div>
          <div className="border-t border-line p-4">
            {(c.failed || (c.invalid && !!c.rows.length && !!c.name.trim())) && (
              <p role="alert" className="text-sm text-danger">
                {t('error')}
              </p>
            )}
            <button
              disabled={c.disabled || saveState !== 'saved'}
              onClick={() => void c.save()}
              className="w-full rounded-control bg-foreground px-4 py-3 font-medium text-background disabled:opacity-50"
            >
              {t(c.mode)} · {c.rows.length}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
export function Combine() {
  const [open, setOpen] = useState(false);
  const t = useTranslations('Organizer');
  return (
    <>
      <button
        className="rounded-control bg-foreground px-4 py-2 text-sm font-semibold text-background"
        onClick={() => setOpen(true)}
      >
        {t('choose')} ↗
      </button>
      {open && <Editor close={() => setOpen(false)} />}
    </>
  );
}
export function TripSummary() {
  const { lists, currentListId, organize, saveState } = useShoppingList();
  const current = lists.find((l) => l.id === currentListId);
  const [error, setError] = useState(false);
  const t = useTranslations('Organizer');
  const router = useRouter();
  if (!current?.tripSources) return null;
  return (
    <section className="my-3 space-y-2 rounded-card bg-teal-soft p-4">
      <h2 className="font-semibold">{t(current.archived ? 'history' : 'shopping')}</h2>
      <p className="text-sm">{current.tripSources.map((s) => s.name).join(' + ')}</p>
      {!current.archived && (
        <button
          className={chip}
          disabled={saveState !== 'saved'}
          onClick={async () => {
            if (!window.confirm(t('checked'))) return;
            try {
              await organize({ mode: 'finish', sources: [snapshot(current)] });
              router.push('/lists');
            } catch {
              setError(true);
            }
          }}
        >
          {t('finish')}
        </button>
      )}
      {error && <p role="alert">{t('error')}</p>}
    </section>
  );
}
