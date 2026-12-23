import { isNative } from './platform';

let swRegistered = false;

export async function registerCustomerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isNative() || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    swRegistered = true;
    return reg;
  } catch {
    return null;
  }
}

export async function requestWebPushPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isNative() || typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (!swRegistered) {
    await registerCustomerServiceWorker();
  }
  return Notification.requestPermission();
}
