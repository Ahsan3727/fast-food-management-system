/**
 * App resume + network reconnect handler for CustomerApp (Capacitor)
 *
 * On native Android:
 *  - App pause/resume → reconnect socket and refetch active data
 *  - Network offline/online → reconnect socket
 *
 * Register once in App.tsx after the socket is ready.
 */
import { isNative } from './platform';

export function registerAppLifecycle(
  reconnectSocket: () => void,
  refetchActiveOrder: () => void,
): () => void {
  const cleanups: Array<() => void> = [];
  let disposed = false;

  if (!isNative()) return () => {};

  // App state change (foreground/background)
  void import('@capacitor/app').then(async ({ App }) => {
    const handle = await App.addListener('appStateChange', (state) => {
      if (state.isActive) {
        // App came to foreground — reconnect socket + refetch current state
        reconnectSocket();
        refetchActiveOrder();
      }
    });
    if (disposed) {
      await handle.remove();
    } else {
      cleanups.push(() => {
        void handle.remove();
      });
    }
  });

  // Network status change
  void import('@capacitor/network').then(async ({ Network }) => {
    const handle = await Network.addListener('networkStatusChange', (status) => {
      if (status.connected) {
        reconnectSocket();
      }
    });
    if (disposed) {
      await handle.remove();
    } else {
      cleanups.push(() => {
        void handle.remove();
      });
    }
  });

  return () => {
    disposed = true;
    cleanups.forEach((fn) => fn());
  };
}
