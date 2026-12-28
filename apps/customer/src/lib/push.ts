/**
 * FCM Push Notification registration for CustomerApp
 *
 * Call initPush() once after login to register for push notifications.
 * On native (Capacitor), uses @capacitor/push-notifications.
 * On web, silently no-ops.
 */
import { isNative } from './platform';
import api from './api';

let pushInitialized = false;
let latestFcmToken: string | null = null;

export function getCachedFcmToken(): string | null {
  return latestFcmToken;
}

export async function initPush(): Promise<void> {
  if (!isNative() || pushInitialized) return; // Web doesn't use FCM
  pushInitialized = true;

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');

    try {
      await PushNotifications.createChannel({
        id: 'fastfood_orders',
        name: 'Order Updates',
        description: 'Live order confirmation and rider delivery updates',
        importance: 4,
        visibility: 1,
      });
    } catch {
      // Non-Android / older SDK
    }

    // Request permission (Android 13+ requires explicit request)
    const result = await PushNotifications.requestPermissions();
    if (result.receive !== 'granted') {
      pushInitialized = false;
      console.warn('[Push] Permission not granted');
      return;
    }

    // Register listeners once before calling register()
    await PushNotifications.removeAllListeners();

    // When we get an FCM token, cache it locally (for guest/limited order push) and save it to the server
    await PushNotifications.addListener('registration', async (token) => {
      latestFcmToken = token.value || null;
      try {
        await api.post('/users/me/fcm-token', { fcmToken: token.value, platform: 'android' });
      } catch (err) {
        console.warn('[Push] Failed to save FCM token', err);
      }
    });

    await PushNotifications.addListener('registrationError', (err) => {
      pushInitialized = false;
      console.error('[Push] Registration error:', err);
    });

    // Foreground push — notify app to refresh queries when socket may be waking up
    await PushNotifications.addListener('pushNotificationReceived', () => {
      window.dispatchEvent(new Event('ff:push-received'));
    });

    // Handle tap on push notification — navigate via React Router event
    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const data = action.notification.data as Record<string, string | undefined>;
      if (data?.orderId) {
        window.dispatchEvent(
          new CustomEvent('ff:navigate', { detail: { to: `/orders/${data.orderId}/track` } }),
        );
      }
    });

    await PushNotifications.register();
  } catch (err) {
    pushInitialized = false;
    console.warn('[Push] Failed to initialize:', err);
  }
}

export async function clearPushToken(): Promise<void> {
  pushInitialized = false;
  latestFcmToken = null;
  if (!isNative()) return;
  try {
    await api.delete('/users/me/fcm-token');
  } catch {
    // Ignore — token cleanup is best-effort
  }
}
