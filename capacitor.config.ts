import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.burhankaya101okey',
  appName: '101 Okey',
  webDir: 'apps/web/dist',
  bundledWebRuntime: false,
  android: {
    backgroundColor: '#17102f',
    allowMixedContent: false,
  },
};

export default config;
