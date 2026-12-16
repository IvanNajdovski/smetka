import { describe, expect, it, vi } from 'vitest';

import { sendWithFallback, smtpSettings } from './mail.service.js';

const mail = { from: 'a@b', to: 'c@d', subject: 's', text: 't', html: 'h' };

describe('sendWithFallback', () => {
  it('uses only the primary when it accepts', async () => {
    const primary = { sendMail: vi.fn().mockResolvedValue({}) };
    const fallback = { sendMail: vi.fn() };
    await sendWithFallback(primary as never, fallback as never, mail, vi.fn());
    expect(fallback.sendMail).not.toHaveBeenCalled();
  });

  it('sends through the fallback when the primary refuses', async () => {
    const primary = { sendMail: vi.fn().mockRejectedValue(new Error('daily quota')) };
    const fallback = { sendMail: vi.fn().mockResolvedValue({}) };
    const onFallback = vi.fn();
    await sendWithFallback(primary as never, fallback as never, mail, onFallback);
    expect(fallback.sendMail).toHaveBeenCalledWith(mail);
    expect(onFallback).toHaveBeenCalledOnce();
  });

  it('rethrows without a fallback', async () => {
    const primary = { sendMail: vi.fn().mockRejectedValue(new Error('down')) };
    await expect(sendWithFallback(primary as never, null, mail, vi.fn())).rejects.toThrow('down');
  });
});

describe('smtpSettings', () => {
  it('uses the verified account sender and routes replies to the monitored inbox', () => {
    expect(smtpSettings({})).toMatchObject({
      from: 'Сметка <accounts@mail.smetka.mk>',
      replyTo: 'contact@smetka.mk',
    });
    expect(smtpSettings({ MAIL_FROM: 'sender@example.com', MAIL_REPLY_TO: 'help@example.com' }))
      .toMatchObject({ from: 'sender@example.com', replyTo: 'help@example.com' });
  });

  it('reads the fallback only alongside a primary', () => {
    const both = smtpSettings({ SMTP_HOST: 'smtp.resend.com', SMTP_PORT: '465', SMTP_FALLBACK_HOST: 'smtp-relay.brevo.com' });
    expect(both.primary).toMatchObject({ host: 'smtp.resend.com', port: 465 });
    expect(both.fallback).toMatchObject({ host: 'smtp-relay.brevo.com', port: 587 });
    expect(smtpSettings({ SMTP_FALLBACK_HOST: 'x' }).fallback).toBeUndefined();
  });
});
