import type { IMailMessage } from '../../common/mail/mail.service.js';

export type TMailLocale = 'mk' | 'en' | 'sq';
export type TAccountEmail = 'reset' | 'verify' | 'email';

/** the website the links open; PUBLIC_SITE_URL, smetka.mk by default */
export const siteUrl = (): string => (process.env.PUBLIC_SITE_URL || 'https://smetka.mk').replace(/\/$/, '');

/** /<locale>/reset-password?token=…, or /<locale>/verify-email?token=… (a
 *  first confirmation and a new address both open the confirm page) */
export const accountLink = (kind: TAccountEmail, locale: TMailLocale, token: string): string =>
  `${siteUrl()}/${locale}/${kind === 'reset' ? 'reset-password' : 'verify-email'}?token=${encodeURIComponent(token)}`;

interface ICopy {
  subject: string;
  lead: string;
  button: string;
  note: string;
}

const COPY: Record<TAccountEmail, Record<TMailLocale, ICopy>> = {
  reset: {
    mk: {
      subject: 'Нова лозинка за Сметка',
      lead: 'Некој побара нова лозинка за вашата сметка на Сметка. Отворете ја врската за да поставите нова лозинка.',
      button: 'Постави нова лозинка',
      note: 'Врската важи 1 час и може да се искористи еднаш. Ако не сте вие, занемарете ја поракава: лозинката останува иста.',
    },
    en: {
      subject: 'Reset your Сметка password',
      lead: 'Someone asked to reset the password of your Сметка account. Open the link to choose a new one.',
      button: 'Choose a new password',
      note: "The link works for 1 hour and only once. If it wasn't you, ignore this email: your password stays the same.",
    },
    sq: {
      subject: 'Fjalëkalim i ri për Сметка',
      lead: 'Dikush kërkoi të rivendosë fjalëkalimin e llogarisë suaj në Сметка. Hapni lidhjen për të zgjedhur një të ri.',
      button: 'Zgjidhni fjalëkalim të ri',
      note: 'Lidhja vlen 1 orë dhe vetëm një herë. Nëse nuk ishit ju, injorojeni këtë email: fjalëkalimi mbetet i njëjtë.',
    },
  },
  email: {
    mk: {
      subject: 'Потврдете ја новата е-пошта за Сметка',
      lead: 'Побаравте вашата сметка на Сметка да ја користи оваа е-пошта. Потврдете за да ја смените.',
      button: 'Потврди нова е-пошта',
      note: 'Врската важи 1 ден. Додека не потврдите, сметката ја користи старата адреса. Ако не сте вие, занемарете ја поракава.',
    },
    en: {
      subject: 'Confirm your new email for Сметка',
      lead: 'You asked for your Сметка account to use this email address. Confirm to make the change.',
      button: 'Confirm new email',
      note: "The link works for 1 day. Until you confirm, the account keeps its old address. If it wasn't you, ignore this email.",
    },
    sq: {
      subject: 'Konfirmoni emailin e ri për Сметка',
      lead: 'Kërkuat që llogaria juaj në Сметка të përdorë këtë adresë emaili. Konfirmoni për ta ndryshuar.',
      button: 'Konfirmo emailin e ri',
      note: 'Lidhja vlen 1 ditë. Derisa të konfirmoni, llogaria mban adresën e vjetër. Nëse nuk ishit ju, injorojeni këtë email.',
    },
  },
  verify: {
    mk: {
      subject: 'Потврдете ја е-поштата за Сметка',
      lead: 'Добредојдовте на Сметка. Потврдете дека оваа е-пошта е ваша.',
      button: 'Потврди е-пошта',
      note: 'Врската важи 7 дена. Ако не сте отвориле сметка, занемарете ја поракава.',
    },
    en: {
      subject: 'Confirm your email for Сметка',
      lead: 'Welcome to Сметка. Confirm that this email address is yours.',
      button: 'Confirm email',
      note: "The link works for 7 days. If you didn't create an account, ignore this email.",
    },
    sq: {
      subject: 'Konfirmoni emailin për Сметка',
      lead: 'Mirë se vini në Сметка. Konfirmoni që kjo adresë emaili është e juaja.',
      button: 'Konfirmo emailin',
      note: 'Lidhja vlen 7 ditë. Nëse nuk keni krijuar llogari, injorojeni këtë email.',
    },
  },
};

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** the email for a reset or confirm link, plain text and simple HTML */
export const accountEmail = (kind: TAccountEmail, locale: TMailLocale, to: string, link: string): IMailMessage => {
  const c = COPY[kind][locale] ?? COPY[kind].mk;
  const href = escapeHtml(link);
  return {
    to,
    subject: c.subject,
    text: `${c.lead}\n\n${link}\n\n${c.note}\n\n— Сметка, smetka.mk`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px;line-height:1.5;color:#1f2933">
<p>${escapeHtml(c.lead)}</p>
<p><a href="${href}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#ffffff;border-radius:8px;text-decoration:none">${escapeHtml(c.button)}</a></p>
<p style="font-size:13px;color:#52606d">${escapeHtml(c.note)}</p>
<p style="font-size:13px;color:#52606d">${href}</p>
<p style="font-size:13px;color:#52606d">— Сметка, smetka.mk</p>
</div>`,
  };
};

const CHANGED: Record<TMailLocale, { subject: string; body: (to: string) => string }> = {
  mk: {
    subject: 'Е-поштата на вашата сметка на Сметка е сменета',
    body: (to) => `Вашата сметка на Сметка сега користи ${to}. Ако не сте вие, пишете ни веднаш на contact@smetka.mk.`,
  },
  en: {
    subject: 'Your Сметка account email was changed',
    body: (to) => `Your Сметка account now uses ${to}. If this wasn't you, write to contact@smetka.mk right away.`,
  },
  sq: {
    subject: 'Emaili i llogarisë suaj në Сметка u ndryshua',
    body: (to) => `Llogaria juaj në Сметка tani përdor ${to}. Nëse nuk ishit ju, na shkruani menjëherë në contact@smetka.mk.`,
  },
};

/** to the old address once the account moved to a new one: no link, only a heads-up */
export const emailChangedNotice = (locale: TMailLocale, oldEmail: string, newEmail: string): IMailMessage => {
  const c = CHANGED[locale] ?? CHANGED.mk;
  const text = c.body(newEmail);
  return {
    to: oldEmail,
    subject: c.subject,
    text: `${text}\n\n— Сметка, smetka.mk`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px;line-height:1.5;color:#1f2933"><p>${escapeHtml(text)}</p><p style="font-size:13px;color:#52606d">— Сметка, smetka.mk</p></div>`,
  };
};
