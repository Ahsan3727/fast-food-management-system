/**
 * Background GPS location service for RiderApp
 *
 * Uses @capacitor-community/background-geolocation (registerPlugin) on native
 * Android so tracking continues reliably when the screen is off, and falls back
 * to foreground @capacitor/geolocation or browser Geolocation when unavailable.
 */
import { registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { isNative } from './platform';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

type LocationCallback = (lat: number, lng: number) => void;

let bgWatcherId: string | null = null;
let watchId: string | null = null;

export async function startLocationTracking(
  _orderId: string,
  onLocation: LocationCallback,
): Promise<void> {
  await stopLocationTracking();

  if (isNative()) {
    try {
      bgWatcherId = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: 'FastFood Rider GPS Active',
          backgroundMessage: 'Sharing live delivery location while on route.',
          requestPermissions: true,
          stale: false,
          distanceFilter: 15,
        },
        (position, error) => {
          if (error) {
            console.warn('[Location] Background watcher error:', error.code, error.message);
            return;
          }
          if (position && Number.isFinite(position.latitude) && Number.isFinite(position.longitude)) {
            onLocation(position.latitude, position.longitude);
          }
        },
      );
      return;
    } catch (err) {
      console.warn('[Location] Background watcher unavailable, falling back to foreground:', err);
    }

    try {
      const { Geolocation } = await import('@capacitor/geolocation');
      const perm = await Geolocation.requestPermissions();
      if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') return;
      watchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 10_000 },
        (pos) => {
          if (pos) onLocation(pos.coords.latitude, pos.coords.longitude);
        },
      );
      return;
    } catch (err) {
      console.error('[Location] Geolocation error:', err);
    }
  } else {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => onLocation(pos.coords.latitude, pos.coords.longitude),
      (err) => console.warn('[Location] Web geo error:', err),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 5_000 },
    );
    watchId = String(id);
  }
}

export async function stopLocationTracking(): Promise<void> {
  if (bgWatcherId !== null) {
    try {
      await BackgroundGeolocation.removeWatcher({ id: bgWatcherId });
    } catch {
      /* ignore */
    }
    bgWatcherId = null;
  }

  if (watchId !== null) {
    if (isNative()) {
      try {
        const { Geolocation } = await import('@capacitor/geolocation');
        await Geolocation.clearWatch({ id: watchId });
      } catch {
        /* ignore */
      }
    } else {
      navigator.geolocation.clearWatch(Number(watchId));
    }
    watchId = null;
  }
}

export async function requestLocationPermission(): Promise<boolean> {
  if (isNative()) {
    try {
      const { Geolocation } = await import('@capacitor/geolocation');
      const perm = await Geolocation.requestPermissions();
      return perm.location === 'granted' || perm.coarseLocation === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}
