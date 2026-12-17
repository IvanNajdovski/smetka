import { NOTIFICATIONS_SERVICE_WORKER, BrowserPushStateEnum } from '@/utils/constants/notifications.constants';
import * as notificationsService from '@/api/services/notifications/notifications.service';
import type { TLocale } from '@/i18n/routing';

// the browser's push subscription for this site: the service worker, the
// PushManager subscription and the copy the API keeps for the signed-in user
export class BrowserPushServices {
  static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.isSecureContext &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  }

  private static async subscription(): Promise<PushSubscription | null> {
    const registration = await navigator.serviceWorker.getRegistration('/');
    return (await registration?.pushManager.getSubscription()) ?? null;
  }

  static async getState(): Promise<BrowserPushStateEnum> {
    if (!BrowserPushServices.isSupported()) return BrowserPushStateEnum.Unsupported;
    if (Notification.permission === 'denied') return BrowserPushStateEnum.Denied;
    const subscription = await BrowserPushServices.subscription();
    if (!subscription) return BrowserPushStateEnum.Off;
    const { enabled } = await notificationsService.getBrowserPushStatus(subscription.endpoint);
    return enabled ? BrowserPushStateEnum.On : BrowserPushStateEnum.Off;
  }

  /** asks permission, subscribes and saves it; nothing happens if refused */
  static async enable(publicKey: string, locale: TLocale): Promise<void> {
    if ((await Notification.requestPermission()) !== 'granted') return;
    await navigator.serviceWorker.register(NOTIFICATIONS_SERVICE_WORKER);
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    const { endpoint, keys } = subscription.toJSON();
    try {
      await notificationsService.subscribeBrowserPush({
        endpoint: endpoint ?? subscription.endpoint,
        locale,
        keys: { p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' },
      });
    } catch (error) {
      await subscription.unsubscribe();
      throw error;
    }
  }

  static async disable(): Promise<void> {
    const subscription = await BrowserPushServices.subscription();
    if (!subscription) return;
    await notificationsService.unsubscribeBrowserPush(subscription.endpoint);
    await subscription.unsubscribe();
  }
}
