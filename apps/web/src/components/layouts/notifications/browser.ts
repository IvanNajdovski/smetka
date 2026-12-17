import { apiClient } from '@/api/api-client';

export async function subscriptionState() {
  if (
    !window.isSecureContext ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  )
    return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const registration = await navigator.serviceWorker.getRegistration('/');
  const sub = await registration?.pushManager.getSubscription();
  if (!sub) return 'off';
  const result = await apiClient.post<{ enabled: boolean }>('/notifications/status', { endpoint: sub.endpoint });
  return result.enabled ? 'on' : 'off';
}

export async function togglePush(enabled: boolean, publicKey: string | null, locale: string) {
  if (enabled) {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;
    if (!publicKey) throw new Error('Missing server key');
    await navigator.serviceWorker.register('/notifications-sw.js');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    try {
      await apiClient.post('/notifications/subscribe', { ...sub.toJSON(), locale });
    } catch (error) {
      await sub.unsubscribe();
      throw error;
    }
  } else {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await apiClient.post('/notifications/unsubscribe', { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
  }
}
