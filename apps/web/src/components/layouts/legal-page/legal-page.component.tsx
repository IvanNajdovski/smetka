import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { LEGAL_UPDATED, SITE_CONTACT_EMAIL, SITE_OPERATOR } from '@/utils/constants/site.constants';
import { formatDay } from '@/utils/helpers/date.helpers';
import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';

import type { ILegalPageProps, ILegalSection, TLegalFeature } from './legal-page.types';

const FEATURES: Record<TLegalFeature, boolean> = { accounts: ACCOUNTS_ENABLED };

// {operator} and {email} in the texts become the operator's name and a
// mailto link; a paragraph starting "- " is a list item
const fill = (text: string, operator: string): ReactNode[] =>
  text
    .replaceAll('{operator}', operator)
    .split('{email}')
    .flatMap((part, i) =>
      i === 0
        ? [part]
        : [
            <a key={i} href={`mailto:${SITE_CONTACT_EMAIL}`} className="font-medium text-teal hover:underline">
              {SITE_CONTACT_EMAIL}
            </a>,
            part,
          ],
    );

// The privacy policy and the terms of use: a plain reading page, texts in
// the Privacy / Terms namespaces (sections as an array, read with t.raw). A
// section marked "with"/"without" a feature shows only while it's on/off
// (Privacy's account section, and its "In short" with or without accounts).
export const LegalPage = ({ namespace }: ILegalPageProps) => {
  const t = useTranslations(namespace);
  const tl = useTranslations('Legal');
  const locale = useLocale();
  const operator = SITE_OPERATOR[locale] ?? SITE_OPERATOR.mk;
  const sections = (t.raw('sections') as ILegalSection[]).filter(
    (s) => (!s.with || FEATURES[s.with]) && (!s.without || !FEATURES[s.without]),
  );

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <nav aria-label={tl('breadcrumb')} className="text-sm text-slate">
        <Link href="/" className="-my-1 inline-block py-1 hover:text-teal">
          ← {tl('home')}
        </Link>
      </nav>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">{t('title')}</h1>
      <p className="mt-2 text-sm text-slate">{tl('updated', { date: formatDay(LEGAL_UPDATED[namespace], locale) })}</p>
      <p className="mt-6 text-base leading-7 text-ink-2">{fill(t('intro'), operator)}</p>

      {sections.map((s, i) => {
        const items = s.p.filter((p) => p.startsWith('- '));
        return (
          <section key={s.h} id={s.id} aria-labelledby={`${namespace}-${i}`} className="mt-10">
            <h2 id={`${namespace}-${i}`} className="text-xl font-semibold tracking-tight">
              {s.h}
            </h2>
            {s.p
              .filter((p) => !p.startsWith('- '))
              .map((p) => (
                <p key={p} className="mt-3 text-base leading-7 text-ink-2">
                  {fill(p, operator)}
                </p>
              ))}
            {items.length ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-ink-2 marker:text-slate">
                {items.map((p) => (
                  <li key={p}>{fill(p.slice(2), operator)}</li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}

      <p className="mt-12 border-t border-line pt-6 text-sm text-slate">
        {namespace === 'Privacy' ? (
          <Link href="/terms" className="-my-1 inline-block py-1 font-medium text-teal hover:underline">
            {tl('seeTerms')}
          </Link>
        ) : (
          <Link href="/privacy" className="-my-1 inline-block py-1 font-medium text-teal hover:underline">
            {tl('seePrivacy')}
          </Link>
        )}
      </p>
    </article>
  );
};
