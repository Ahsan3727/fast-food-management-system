import { isNative } from './platform';
import api from './api';

let pushInitialized = false;

export async function initPush(): Promise<void> {
  if (!isNative() || pushInitialized) return;
  pushInitialized = true;

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');

    try {
      await PushNotifications.createChannel({
        id: 'fastfood_orders',
        name: 'Delivery Jobs',
        description: 'New delivery offers and assignment updates',
        importance: 5,
        visibility: 1,
      });
    } catch {
      // ignore if unsupported
    }

    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      pushInitialized = false;
      return;
    }

    await PushNotifications.removeAllListeners();

    await PushNotifications.addListener('registration', async (token) => {
      try {
        await api.post('/users/me/fcm-token', { fcmToken: token.value, platform: 'android' });
      } catch (err) {
        console.warn('[RiderPush] Failed to save FCM token', err);
      }
    });

    await PushNotifications.addListener('registrationError', () => {
      pushInitialized = false;
    });

    await PushNotifications.addListener('pushNotificationReceived', () => {
      window.dispatchEvent(new Event('ff:push-received'));
    });

    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const data = action.notification.data as Record<string, string | undefined>;
      const to = data?.orderId ? `/order/${data.orderId}` : '/';
      window.dispatchEvent(new CustomEvent('ff:navigate', { detail: { to } }));
    });

    await PushNotifications.register();
  } catch (err) {
    pushInitialized = false;
    console.warn('[RiderPush] Failed to initialize:', err);
  }
}

export async function clearPushToken(): Promise<void> {
  pushInitialized = false;
  if (!isNative()) return;
  try {
    await api.delete('/users/me/fcm-token');
  } catch {
    // best-effort cleanup
  }
}
