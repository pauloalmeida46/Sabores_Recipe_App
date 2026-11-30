import React, { useCallback, useEffect } from 'react';
import { Platform, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  PlayfairDisplay_400Regular,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import { RootNavigator } from './src/navigation/RootNavigator';
import { SessionProvider } from './src/state/SessionContext';
import { colors } from './src/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded] = useFonts({
    PlayfairDisplay_400Regular,
    PlayfairDisplay_600SemiBold,
    PlayfairDisplay_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <StatusBar style="dark" />
          {/* Android's own back/home/recents bar sat flush against the app's bottom tab bar, making
              mis-taps on the system bar easy — hiding it reduces that without removing it outright:
              a swipe up from the bottom edge still reveals it temporarily (standard Android behavior),
              it just isn't shown by default anymore. No equivalent concept on iOS/web. */}
          {Platform.OS === 'android' && <NavigationBar hidden style="dark" />}
          <NavigationContainer>
            <RootNavigator />
          </NavigationContainer>
        </View>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
