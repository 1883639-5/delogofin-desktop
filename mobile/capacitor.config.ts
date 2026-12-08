import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.delogofin.mobile',
  appName: 'DelogoFin',
  webDir: 'dist',
  android: {
    backgroundColor: '#0f1519',
    allowMixedContent: false,
  },
};

export default config;
