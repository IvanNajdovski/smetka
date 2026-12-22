'use client';
import { ProductActions } from '@/components/buttons/product-actions/product-actions.component';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { useLocale, useTranslations } from 'next-intl';
import { formatWeight, isWeighed, gramUnit, listIcon } from '@smetka/api-client';
import { LINE_QTY_MAX, LINE_QTY_MIN } from '@smetka/validation';
import { useShoppingList } from '@/context/shopping-list/useShoppingList.hook';
import { useRouter } from '@/i18n/navigation';
import { modesFor, useCombine } from './use-combine';

const chip =
  'rounded-card border border-line bg-surface px-3 py-2 text-sm text-foreground aria-pressed:border-teal aria-pressed:bg-teal-soft aria-pressed:text-teal';
const field = 'block w-full rounded-card border border-line bg-surface p-2 text-foreground';
// list management: merge, copy or move (several lists are shopped on /shop);
// the caller owns whether it is open
export function CombineDialog({ close }: { close: () => void }) {
  const t = useTranslations('Organizer');
  const locale = useLocale();
  const router = useRouter();
  const c = useCombine(t('shopping'), (id) => {
    close();
    router.push('/list/' + id);
  });
  const modes = modesFor();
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
            {t('organize')}
            <button aria-label="Close" onClick={close} disabled={c.busy}>
              ×
            </button>
          </DialogTitle>
          <div className="space-y-4 overflow-y-auto p-4">
            {modes.length > 1 && (
            <div className="grid grid-cols-3 gap-2">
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
            )}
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
                        {item.name} {isWeighed(item) ? `· ${formatWeight(item.qty, locale)}` : `× ${item.qty}`}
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
                <b className="text-sm">{t('quantities')}</b>
                {c.rows.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm"
                  >
                    <label className="flex flex-1 items-center justify-between gap-2">
                      {row.name}
                      {/* sold by weight: in grams */}
                      <input
                        type="number"
                        min={isWeighed(row) ? LINE_QTY_MIN * 1000 : 1}
                        max={isWeighed(row) ? LINE_QTY_MAX * 1000 : LINE_QTY_MAX}
                        className="ml-auto w-20 rounded-control border border-line bg-background p-1"
                        value={isWeighed(row) ? Math.round((c.quantities[row.id] ?? row.qty) * 1000) : (c.quantities[row.id] ?? row.qty)}
                        onChange={(e) => {
                          const n = Math.round(Number(e.target.value));
                          c.quantity(row.id, isWeighed(row) ? n / 1000 : n);
                        }}
                      />
                      {isWeighed(row) ? <span className="text-slate">{gramUnit(locale)}</span> : null}
                    </label>
                    <ProductActions details={row} goldProductId={row.id} name={row.name} />
                  </div>
                ))}
              </div>
            )}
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
              {`${t(c.mode)} · ${c.rows.length}`}
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
