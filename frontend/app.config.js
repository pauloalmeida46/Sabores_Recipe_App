/**
 * Dynamic config (replaces the old static app.json) so we can bake a fixed
 * backend URL into EAS builds via `extra.apiBaseUrl` — read at runtime by
 * src/api/config.ts. Only set for build profiles that define `API_BASE_URL`
 * in eas.json's `env` (preview/production); absent in local dev, where
 * config.ts falls back to its existing LAN-IP auto-discovery.
 */
module.exports = {
  expo: {
    name: 'Sabores',
    slug: 'sabores-app',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    backgroundColor: '#FAF8F2',
    ios: {
      supportsTablet: true,
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          'Usamos sua localização, só quando você pede, para sugerir receitas da estação do ano da sua região.',
      },
    },
    android: {
      package: 'com.pauloalmeida46.sabores',
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      'expo-font',
      'expo-splash-screen',
      [
        'expo-location',
        {
          locationWhenInUsePermission:
            'Usamos sua localização, só quando você pede, para sugerir receitas da estação do ano da sua região.',
        },
      ],
      [
        'expo-camera',
        {
          cameraPermission:
            'Usamos a câmera, só quando você pede, para ler o QR code de uma receita compartilhada. A leitura acontece no próprio aparelho, sem enviar nada pela internet.',
        },
      ],
      // US-040 — lets the generated recipe video (downloaded via expo-file-system) be shared/saved through the OS share sheet.
      'expo-sharing',
      // US-016 — real on-device speech-to-text for voice search (adds RECORD_AUDIO on Android automatically).
      'expo-speech-recognition',
      // Lets App.tsx hide the Android system nav bar (back/home/recents) so it stops overlapping the app's own bottom tab bar.
      'expo-navigation-bar',
    ],
    extra: {
      apiBaseUrl: process.env.API_BASE_URL || null,
      eas: {
        projectId: 'ddc623de-c786-425d-ac0b-c35fc021074f',
      },
    },
  },
};
