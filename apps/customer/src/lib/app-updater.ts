import { createAppUpdaterClient, resolveAppVersion } from '@fastfood/utils';
import { isNative, openUrl } from './platform';

const BUILD_VERSION = resolveAppVersion(import.meta.env?.VITE_APP_VERSION);

export const customerUpdater = createAppUpdaterClient({
  buildVersion: BUILD_VERSION,
  isNative,
  openExternalUrl: openUrl,
  loadUpdater: () => import('@capgo/capacitor-updater'),
  loadApp: () => import('@capacitor/app'),
});
