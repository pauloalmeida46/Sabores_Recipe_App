import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, HeaderBar, RecipeListItem } from '../components';
import { Recipe } from '../data/types';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { resolveImageUrl } from '../api/config';
import { followUser, getPublicProfile, unfollowUser, PublicUserProfile } from '../api/social';
import { RecipeDetail } from '../api/recipes';

/** Same adapter every screen rendering a backend recipe into `RecipeListItem` has its own copy of (e.g. RecipesScreen.tsx). */
function toDisplayRecipe(recipe: RecipeDetail): Recipe {
  return {
    id: recipe.id,
    title: recipe.title,
    cuisine: recipe.cuisine,
    glyph: recipe.glyph,
    imageUrl: recipe.imageUrl,
    unsafe: recipe.safety === 'unsafe',
    durationMin: recipe.durationMin,
    difficulty: recipe.difficulty,
    servings: recipe.servings,
    safeForRestrictions: recipe.safety === 'certified',
    pantryHave: 0,
    pantryTotal: 0,
    calories: recipe.calories,
    costPerServing: recipe.costPerServing,
    tags: recipe.tags,
    ingredients: [],
    steps: [],
    nutrition: [],
  };
}

/**
 * US-063 — reached by tapping a "Pessoas" row (not the follow button, see
 * FeedScreen.tsx's PersonRow). Recipes are private per account, but this
 * view is the one deliberate exception: browsing who someone is and what
 * they've cooked is how you decide whether to follow them in the first
 * place, not a general search/discovery leak (see backend social.types.ts's
 * PublicUserProfile doc comment).
 */
export function UserProfileScreen({ navigation, route }: RootScreenProps<'UserProfile'>) {
  const { userId } = route.params;

  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getPublicProfile(userId)
      .then(setProfile)
      .catch((err) => setError(err instanceof Error ? err.message : 'Não foi possível carregar o perfil.'))
      .finally(() => setLoading(false));
  }, [userId]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  async function handleToggleFollow() {
    if (!profile) return;
    setFollowBusy(true);
    try {
      if (profile.isFollowing) await unfollowUser(profile.id);
      else await followUser(profile.id);
      setProfile((prev) => (prev ? { ...prev, isFollowing: !prev.isFollowing } : prev));
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível atualizar.');
    } finally {
      setFollowBusy(false);
    }
  }

  return (
    <Screen>
      <HeaderBar title="Perfil" onBack={() => navigation.goBack()} />
      {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
      {!loading && error && (
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>{error}</Text>
        </View>
      )}
      {!loading && !error && profile && (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.headerRow}>
            <View style={styles.avatar}>
              {profile.avatarUrl ? (
                <Image source={{ uri: resolveImageUrl(profile.avatarUrl) }} style={styles.avatarImage} resizeMode="cover" />
              ) : (
                <Feather name="user" size={32} color={colors.ink} />
              )}
            </View>
            <Text style={typography.cardTitle}>{profile.name}</Text>
            <Text style={styles.recipeCount}>
              {profile.recipeCount} {profile.recipeCount === 1 ? 'receita' : 'receitas'} ·{' '}
              {profile.followerCount} {profile.followerCount === 1 ? 'seguidor' : 'seguidores'}
            </Text>
            <Pressable
              onPress={handleToggleFollow}
              disabled={followBusy}
              style={[styles.followButton, profile.isFollowing && styles.followButtonActive]}
            >
              {followBusy ? (
                <ActivityIndicator color={profile.isFollowing ? colors.ink : colors.white} size="small" />
              ) : (
                <Text style={[styles.followButtonText, profile.isFollowing && styles.followButtonTextActive]}>
                  {profile.isFollowing ? 'Seguindo' : 'Seguir'}
                </Text>
              )}
            </Pressable>
          </View>

          <Text style={styles.sectionLabel}>RECEITAS</Text>
          {profile.recipes.length === 0 && <Text style={styles.infoText}>Nenhuma receita ainda.</Text>}
          {profile.recipes.map((recipe) => (
            <RecipeListItem
              key={recipe.id}
              recipe={toDisplayRecipe(recipe)}
              subtitle={`${recipe.ingredients.length} ingredientes`}
              onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
            />
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  spinner: { marginVertical: spacing.xxxl },
  infoBox: { borderWidth: 1, borderColor: colors.divider, borderRadius: radii.m, padding: spacing.l, marginHorizontal: spacing.l },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  headerRow: { alignItems: 'center', marginTop: spacing.l, marginBottom: spacing.xl },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: spacing.m,
  },
  avatarImage: { width: 88, height: 88 },
  recipeCount: { fontSize: 13, color: colors.textSecondary, marginTop: 4, marginBottom: spacing.l },
  followButton: {
    minWidth: 140,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: radii.s,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followButtonActive: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.borderStrong },
  followButtonText: { fontSize: 14, fontWeight: '600', color: colors.white },
  followButtonTextActive: { color: colors.ink },
  sectionLabel: { fontSize: 11, letterSpacing: 1, fontWeight: '600', color: colors.textTertiary, marginBottom: spacing.s },
});
