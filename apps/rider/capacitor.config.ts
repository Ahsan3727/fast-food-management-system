import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fastfood.rider',
  appName: 'FastFood Rider',
  webDir: 'dist',
  plugins: {
    SplashScreen: {
      launchShowDuration: 450,
      launchAutoHide: true,
      launchFadeOutDuration: 250,
      backgroundColor: '#0C0A09',
      androidSplashResourceName: 'splash',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    CapacitorUpdater: {
      autoUpdate: false,
      resetWhenUpdate: true,
    },
    Geolocation: {
      permissions: ['location', 'coarseLocation'],
    },
    // Background geolocation (add plugin later: npm install @capacitor-community/background-geolocation)
    // BackgroundGeolocation: { ... }
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
