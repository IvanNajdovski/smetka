import { Injectable, Logger } from '@nestjs/common';

import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface IMailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** SMTP settings from the environment; any provider with SMTP works
 *  (Resend, Brevo, Amazon SES...). Without SMTP_HOST nothing is sent. */
export const smtpSettings = (env: NodeJS.ProcessEnv = process.env) => ({
  host: env.SMTP_HOST || undefined,
  port: Number(env.SMTP_PORT || 587),
  user: env.SMTP_USER || undefined,
  pass: env.SMTP_PASS || undefined,
  from: env.MAIL_FROM || 'Сметка <no-reply@smetka.mk>',
});

// Account emails (reset password, confirm email). Without SMTP_HOST the
// message isn't sent: outside production its text (with the link) goes to
// the log so the flow can be tried locally; in production only a warning,
// since the link is as good as a password.
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly settings = smtpSettings();
  private readonly transport: Transporter | null = this.settings.host
    ? nodemailer.createTransport({
        host: this.settings.host,
        port: this.settings.port,
        secure: this.settings.port === 465,
        auth: this.settings.user ? { user: this.settings.user, pass: this.settings.pass } : undefined,
      })
    : null;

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
    await this.transport.sendMail({ from: this.settings.from, ...message });
  }
}
