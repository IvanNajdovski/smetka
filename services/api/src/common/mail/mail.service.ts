import { Injectable, Logger } from '@nestjs/common';

import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface IMailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface ISmtpServer {
  host: string;
  port: number;
  user?: string;
  pass?: string;
}

const server = (host?: string, port?: string, user?: string, pass?: string): ISmtpServer | undefined =>
  host ? { host, port: Number(port || 587), user: user || undefined, pass: pass || undefined } : undefined;

/** SMTP settings from the environment; any provider with SMTP works
 *  (Resend, Brevo, Amazon SES...). `primary` from SMTP_*, `fallback` from
 *  SMTP_FALLBACK_* (another provider, used when the first refuses a message:
 *  its daily limit or an outage). Without SMTP_HOST nothing is sent. */
export const smtpSettings = (env: NodeJS.ProcessEnv = process.env) => ({
  primary: server(env.SMTP_HOST, env.SMTP_PORT, env.SMTP_USER, env.SMTP_PASS),
  fallback: env.SMTP_HOST
    ? server(env.SMTP_FALLBACK_HOST, env.SMTP_FALLBACK_PORT, env.SMTP_FALLBACK_USER, env.SMTP_FALLBACK_PASS)
    : undefined,
  replyTo: env.MAIL_REPLY_TO || 'contact@smetka.mk',
  from: env.MAIL_FROM || 'Сметка <accounts@mail.smetka.mk>',
});

const transportFor = (s: ISmtpServer): Transporter =>
  nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.port === 465,
    auth: s.user ? { user: s.user, pass: s.pass } : undefined,
  });

// Account emails (reset password, confirm email). Without SMTP_HOST the
// message isn't sent: outside production its text (with the link) goes to
// the log so the flow can be tried locally; in production only a warning,
// since the link is as good as a password. A message the first server
// refuses goes out through the fallback server, if one is set.
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly settings = smtpSettings();
  private readonly transport: Transporter | null = this.settings.primary ? transportFor(this.settings.primary) : null;
  private readonly fallback: Transporter | null = this.settings.fallback ? transportFor(this.settings.fallback) : null;

  get isConfigured(): boolean {
    return this.transport !== null;
  }

  async send(message: IMailMessage): Promise<void> {
    if (!this.transport) {
      if (process.env.NODE_ENV === 'production') {
        this.logger.warn(`SMTP_HOST not set: "${message.subject}" not sent`);
      } else {
        this.logger.log(`(not sent, no SMTP_HOST) to ${message.to}: ${message.subject}\n${message.text}`);
      }
      return;
    }
    await sendWithFallback(this.transport, this.fallback, { ...message, from: this.settings.from, replyTo: this.settings.replyTo }, (error) =>
      this.logger.warn(`"${message.subject}" refused by ${this.settings.primary?.host} (${errorText(error)}); trying ${this.settings.fallback?.host}`),
    );
  }
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/** sends through `primary`; on any error, through `fallback` when there is
 *  one (its error is the one thrown), else rethrows */
export const sendWithFallback = async (
  primary: Pick<Transporter, 'sendMail'>,
  fallback: Pick<Transporter, 'sendMail'> | null,
  mail: IMailMessage & { from: string; replyTo?: string },
  onFallback: (error: unknown) => void,
): Promise<void> => {
  try {
    await primary.sendMail(mail);
  } catch (error: unknown) {
    if (!fallback) throw error;
    onFallback(error);
    await fallback.sendMail(mail);
  }
};
