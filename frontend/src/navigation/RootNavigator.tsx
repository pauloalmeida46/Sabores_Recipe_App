import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { TabNavigator } from './TabNavigator';
import { LoginScreen } from '../screens/LoginScreen';
import { SignUpScreen } from '../screens/SignUpScreen';
import { RecipeDetailScreen } from '../screens/RecipeDetailScreen';
import { GuidedCookingScreen } from '../screens/GuidedCookingScreen';
import { RecipeVideoModeScreen } from '../screens/RecipeVideoModeScreen';
import { ShoppingListScreen } from '../screens/ShoppingListScreen';
import { PantryInsightsScreen } from '../screens/PantryInsightsScreen';
import { NewRecipeChooseScreen } from '../screens/NewRecipeChooseScreen';
import { ImportRecipeScreen } from '../screens/ImportRecipeScreen';
import { NewRecipeFormScreen } from '../screens/NewRecipeFormScreen';
import { RateRecipeScreen } from '../screens/RateRecipeScreen';
import { TechniqueDetailScreen } from '../screens/TechniqueDetailScreen';
import { OccasionPlanScreen } from '../screens/OccasionPlanScreen';
import { DayPrepScheduleScreen } from '../screens/DayPrepScheduleScreen';
import { CookHistoryScreen } from '../screens/CookHistoryScreen';
import { CollectionsScreen } from '../screens/CollectionsScreen';
import { SharedCollectionScreen } from '../screens/SharedCollectionScreen';
import { ScanRecipeQrScreen } from '../screens/ScanRecipeQrScreen';
import { FeedScreen } from '../screens/FeedScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { UserProfileScreen } from '../screens/UserProfileScreen';
import { Screen } from '../components';
import { colors } from '../theme';
import { useSession } from '../state/SessionContext';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Auth flow, following the standard React Navigation v7 pattern of
 * conditionally rendering a different set of `Stack.Screen`s based on
 * session state, inside a single `NavigationContainer` (already provided by
 * `App.tsx`) — see https://reactnavigation.org/docs/auth-flow.
 */
export function RootNavigator() {
  const { user, loading } = useSession();

  if (loading) {
    return (
      <Screen>
        <View style={styles.splash}>
          <ActivityIndicator color={colors.ink} />
        </View>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName="Login">
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="SignUp" component={SignUpScreen} />
      </Stack.Navigator>
    );
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName="Tabs">
      <Stack.Screen name="Tabs" component={TabNavigator} />
      <Stack.Screen
        name="RecipeDetail"
        component={RecipeDetailScreen}
        options={{ presentation: 'card' }}
      />
      <Stack.Screen
        name="GuidedCooking"
        component={GuidedCookingScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen
        name="RecipeVideoMode"
        component={RecipeVideoModeScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen name="ShoppingList" component={ShoppingListScreen} />
      <Stack.Screen name="PantryInsights" component={PantryInsightsScreen} />
      <Stack.Screen
        name="NewRecipeChoose"
        component={NewRecipeChooseScreen}
        options={{ presentation: 'modal' }}
      />
      <Stack.Screen name="NewRecipeForm" component={NewRecipeFormScreen} />
      <Stack.Screen name="ImportRecipe" component={ImportRecipeScreen} />
      <Stack.Screen
        name="RateRecipe"
        component={RateRecipeScreen}
        options={{ presentation: 'modal' }}
      />
      <Stack.Screen name="TechniqueDetail" component={TechniqueDetailScreen} />
      <Stack.Screen name="OccasionPlan" component={OccasionPlanScreen} />
      <Stack.Screen name="DayPrepSchedule" component={DayPrepScheduleScreen} />
      <Stack.Screen name="CookHistory" component={CookHistoryScreen} />
      <Stack.Screen name="Collections" component={CollectionsScreen} />
      <Stack.Screen name="SharedCollection" component={SharedCollectionScreen} />
      <Stack.Screen name="ScanRecipeQr" component={ScanRecipeQrScreen} />
      <Stack.Screen name="Feed" component={FeedScreen} />
      <Stack.Screen name="Backup" component={BackupScreen} />
      <Stack.Screen name="UserProfile" component={UserProfileScreen} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
