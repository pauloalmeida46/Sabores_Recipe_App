import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, SectionHeader, RecipeHeroCard, RecipeMiniCard, StatTile, IconCircleButton } from '../components';
import { pantrySummary } from '../data';
import { Recipe } from '../data/types';
import { colors, radii, spacing, typography } from '../theme';
import { TabScreenProps } from '../navigation/types';
import { getSuggestions, getCommunityRatings, listRecipes, RecipeDetail, RecipeSuggestion, SuggestionRecipe } from '../api/recipes';
import { getPantrySummary, PantrySummary } from '../api/pantry';
import { getProfile } from '../api/profile';
import { normalize } from '../utils/allergens';
import { useSession } from '../state/SessionContext';
import {
  computeSocialRecommendations,
  deriveMyAgeBand,
  RecommendedRecipe,
  SocialRecommendationsResult,
} from '../utils/socialRecommendations';

/** Adapts a `RecipeDetail` (full recipe read) into the local `Recipe` shape the mini card expects — same idea as `toDisplayRecipe` below, for the "Recomendado por quem é como você" section (US-051). */
function toDisplayRecipeFromDetail(recipe: RecipeDetail): Recipe {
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
    pantryTotal: recipe.ingredients.length,
    calories: recipe.calories,
    costPerServing: recipe.costPerServing,
    tags: recipe.tags,
    ingredients: [],
    steps: [],
    nutrition: [],
  };
}

/** Adapts a backend suggestion into the local `Recipe` shape the existing hero/mini cards expect. `ingredients`/`steps`/`nutrition` aren't rendered by these cards, so they're left empty here. */
function toDisplayRecipe(recipe: SuggestionRecipe, pantryHave: number, pantryTotal: number): Recipe {
  return {
    id: recipe.id,
    title: recipe.title,
    cuisine: recipe.cuisine,
    glyph: recipe.glyph,
    imageUrl: recipe.imageUrl,
    unsafe: recipe.safety === 'unsafe',
    durationMin: recipe.totalTimeMin,
    difficulty: recipe.difficulty,
    servings: recipe.servings,
    safeForRestrictions: recipe.safety === 'certified',
    pantryHave,
    pantryTotal,
    calories: recipe.calories,
    costPerServing: recipe.costPerServing,
    tags: recipe.tags,
    ingredients: [],
    steps: [],
    nutrition: [],
  };
}

interface EmptyState {
  message?: string;
  guidance?: string[];
  fallback: RecipeSuggestion[];
}

/** Was hardcoded to literally "Boa noite" before — now a real time-of-day greeting. */
function greetingForHour(hour: number): string {
  if (hour < 5) return 'Boa noite';
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function HomeScreen({ navigation }: TabScreenProps<'Home'>) {
  const { user } = useSession();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<RecipeSuggestion[]>([]);
  const [emptyState, setEmptyState] = useState<EmptyState | null>(null);
  // Resumo real da despensa desta conta (total e itens vencendo em breve).
  const [summary, setSummary] = useState<PantrySummary | null>(null);

  // US-051 — "Recomendado por quem é como você": computed entirely on this
  // device (see utils/socialRecommendations.ts#computeSocialRecommendations)
  // from the anonymized community-ratings payload + this account's own
  // profile. `null` while loading/unavailable; `recipesById` resolves each
  // recommendation's id to the full recipe for display.
  const [socialResult, setSocialResult] = useState<SocialRecommendationsResult | null>(null);
  const [socialRecipesById, setSocialRecipesById] = useState<Map<string, RecipeDetail>>(new Map());

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    // Separado das sugestões: se falhar, só os números ficam com "–".
    getPantrySummary()
      .then(setSummary)
      .catch(() => setSummary(null));

    // US-051 — independent of the pantry-based suggestions above: a failure
    // here just leaves the "Recomendado por quem é como você" section hidden.
    Promise.all([getProfile(), getCommunityRatings(), listRecipes()])
      .then(([profile, communityRatings, allRecipes]) => {
        const myAgeBand = profile.age != null ? deriveMyAgeBand(profile.age) : 'desconhecida';
        const myRegion = profile.region ?? null;
        const myRestrictionKeys = profile.restrictions
          .filter((r) => r.active)
          .map((r) => normalize(r.allergenKey || r.label));
        const result = computeSocialRecommendations(
          { ageBand: myAgeBand, region: myRegion, restrictionKeys: myRestrictionKeys },
          communityRatings
        );
        setSocialResult(result);
        setSocialRecipesById(new Map(allRecipes.map((r) => [r.id, r])));
      })
      .catch(() => {
        setSocialResult(null);
        setSocialRecipesById(new Map());
      });

    getSuggestions()
      .then((result) => {
        if (result.empty) {
          setSuggestions([]);
          setEmptyState({
            message: result.message,
            guidance: result.guidance,
            fallback: result.fallbackSuggestions ?? [],
          });
        } else {
          setSuggestions(result.suggestions);
          setEmptyState(null);
        }
      })
      .catch((err) => {
        setSuggestions([]);
        setEmptyState(null);
        setError(err instanceof Error ? err.message : 'Não foi possível carregar sugestões.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  const featured = suggestions[0];
  const rest = suggestions.slice(1);

  // US-051 — recommendations resolved to full recipes, in the order the
  // local similarity computation ranked them; a recipe that no longer exists
  // (deleted after being rated) is simply skipped.
  const resolvedSocialRecommendations: Array<{ recipe: RecipeDetail; item: RecommendedRecipe }> =
    socialResult?.status === 'ok'
      ? socialResult.recommendations
          .map((item) => {
            const recipe = socialRecipesById.get(item.recipeId);
            return recipe ? { recipe, item } : null;
          })
          .filter((entry): entry is { recipe: RecipeDetail; item: RecommendedRecipe } => !!entry)
      : [];

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View>
            <Text style={typography.eyebrow}>{greetingForHour(new Date().getHours())}</Text>
            <Text style={typography.screenTitle}>{user?.name?.split(' ')[0] ?? ''}</Text>
          </View>
          <IconCircleButton size={48} onPress={() => navigation.navigate('Profile')}>
            <Feather name="user" size={20} color={colors.ink} />
          </IconCircleButton>
        </View>

        <Text style={[typography.sectionLabel, styles.cardLabel]}>O que vamos cozinhar hoje?</Text>

        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        )}

        {!loading && !error && featured && (
          <RecipeHeroCard
            recipe={toDisplayRecipe(featured.recipe, featured.pantryHave, featured.pantryTotal)}
            onPress={() => navigation.navigate('RecipeDetail', { recipeId: featured.recipe.id })}
          />
        )}

        {!loading && !error && !featured && emptyState && (
          <View style={styles.infoBox}>
            <Text style={styles.infoTitle}>{emptyState.message}</Text>
            {emptyState.guidance?.map((tip) => (
              <Text key={tip} style={styles.infoText}>
                • {tip}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <SectionHeader
            label="Sua despensa"
            actionLabel="Ver tudo"
            onPressAction={() => navigation.navigate('Pantry')}
          />
          <View style={styles.statsRow}>
            <StatTile value={summary ? summary.total : '–'} label="itens cadastrados" />
            <StatTile value={summary ? summary.expiringSoon : '–'} label="vencendo em breve" highlighted />
            <StatTile value={pantrySummary.preparedThisMonth} label="preparadas no mês" />
          </View>
        </View>

        {!loading && !error && rest.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              label="Sugestões para você"
              actionLabel="Ver mais"
              onPressAction={() => navigation.navigate('Recipes')}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {rest.map((s) => (
                <RecipeMiniCard
                  key={s.recipe.id}
                  recipe={toDisplayRecipe(s.recipe, s.pantryHave, s.pantryTotal)}
                  onPress={() => navigation.navigate('RecipeDetail', { recipeId: s.recipe.id })}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* US-051 — only rendered once the local computation has an answer either way (AC3 covers the "not enough" case explicitly). */}
        {socialResult && (
          <View style={styles.section}>
            <SectionHeader label="Recomendado por quem é como você" />
            {socialResult.status === 'not-enough-similar-users' ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Ainda não há usuários suficientes com um perfil parecido com o seu (idade, região e
                  restrições) para gerar recomendações. Complete seu perfil e volte mais tarde.
                </Text>
              </View>
            ) : resolvedSocialRecommendations.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {resolvedSocialRecommendations.map(({ recipe }) => (
                  <RecipeMiniCard
                    key={recipe.id}
                    recipe={toDisplayRecipeFromDetail(recipe)}
                    onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
                  />
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.infoText}>
                Encontramos usuários parecidos com você, mas nenhuma receita avaliada por eles ainda.
              </Text>
            )}
          </View>
        )}

        {!loading && !error && emptyState && emptyState.fallback.length > 0 && (
          <View style={styles.section}>
            <SectionHeader label="Receitas mais próximas (faltam mais itens)" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {emptyState.fallback.map((s) => (
                <RecipeMiniCard
                  key={s.recipe.id}
                  recipe={toDisplayRecipe(s.recipe, s.pantryHave, s.pantryTotal)}
                  onPress={() => navigation.navigate('RecipeDetail', { recipeId: s.recipe.id })}
                />
              ))}
            </ScrollView>
          </View>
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.s,
    marginBottom: spacing.l,
  },
  cardLabel: {
    marginBottom: spacing.m,
  },
  section: {
    marginTop: spacing.xxl,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.m,
  },
  spinner: {
    marginVertical: spacing.xl,
  },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    marginBottom: spacing.s,
  },
  infoText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
});
