import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, HeaderBar, RecipeListItem } from '../components';
import { Recipe } from '../data/types';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getTechnique, TechniqueWithRecipes } from '../api/techniques';
import { RecipeDetail } from '../api/recipes';

/** Same adaptation RecipesScreen.tsx uses for search results: this context
 * doesn't render ingredients/steps or a meaningful pantry badge either. */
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

export function TechniqueDetailScreen({ navigation, route }: RootScreenProps<'TechniqueDetail'>) {
  const { techniqueId } = route.params;
  const [technique, setTechnique] = useState<TechniqueWithRecipes | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getTechnique(techniqueId)
      .then(setTechnique)
      .catch((err) => setError(err instanceof Error ? err.message : 'Não foi possível carregar a técnica.'))
      .finally(() => setLoading(false));
  }, [techniqueId]);

  return (
    <Screen>
      <HeaderBar title="Técnica culinária" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        )}

        {!loading && !error && technique && (
          <>
            <Text style={typography.screenTitle}>{technique.name}</Text>

            {/* AC1: explicação breve da técnica, exibida ANTES da lista de receitas. */}
            <Text style={styles.description}>{technique.description}</Text>

            {/* US-069: videoUrl is always null in this mock build (see
                api/techniques.ts's doc comment) — an explicit placeholder
                instead of a broken/blank player. */}
            <View style={styles.videoPlaceholder}>
              <Feather name="video-off" size={20} color={colors.textTertiary} />
              <Text style={styles.videoPlaceholderText}>Vídeo não disponível nesta versão</Text>
            </View>

            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>
              RECEITAS QUE USAM ESSA TÉCNICA · {technique.recipes.length}
            </Text>

            {technique.recipes.length === 0 && (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Nenhuma receita cadastrada usa essa técnica ainda.
                </Text>
              </View>
            )}

            {technique.recipes.map((recipe) => (
              <RecipeListItem
                key={recipe.id}
                recipe={toDisplayRecipe(recipe)}
                subtitle={`${recipe.ingredients.length} ingredientes`}
                onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
              />
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.l,
    paddingBottom: spacing.xxxl,
  },
  spinner: {
    marginVertical: spacing.xxl,
  },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
  },
  infoText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    color: colors.ink,
    lineHeight: 21,
    marginTop: spacing.m,
  },
  videoPlaceholder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    paddingVertical: spacing.l,
    paddingHorizontal: spacing.l,
    marginTop: spacing.l,
    justifyContent: 'center',
  },
  videoPlaceholderText: {
    fontSize: 13,
    color: colors.textTertiary,
  },
  sectionLabel: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
  },
  sectionSpacing: {
    marginTop: spacing.xl,
    marginBottom: spacing.s,
  },
});
