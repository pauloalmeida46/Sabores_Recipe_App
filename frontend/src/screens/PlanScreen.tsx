import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Placeholder, Button } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { TabScreenProps } from '../navigation/types';
import {
  generatePlan,
  generatePlanDiet,
  getPlanWeek,
  MealSlot,
  PlanSlot,
  PlanWeek,
  setPlanMeal,
  swapPlanMeals,
  Weekday,
} from '../api/plan';
import { getNutrition, listRecipes, NutritionTotals, RecipeDetail } from '../api/recipes';
import { useSession } from '../state/SessionContext';
import { useSyncPolling } from '../utils/sync';

const MEAL_LABELS: { key: MealSlot; label: string }[] = [
  { key: 'almoco', label: 'Almoço' },
  { key: 'jantar', label: 'Jantar' },
  { key: 'lanche', label: 'Lanche' },
];

const WEEKDAY_NAMES: Record<Weekday, string> = {
  SEG: 'segunda',
  TER: 'terça',
  QUA: 'quarta',
  QUI: 'quinta',
  SEX: 'sexta',
  SÁB: 'sábado',
  DOM: 'domingo',
};

/** Index of today in the SEG..DOM week (JS getDay() is 0=Sunday). */
function todayIndex(): number {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

type DaySummary = Pick<NutritionTotals, 'calories' | 'protein' | 'carbs' | 'fat'>;

function formatAmount(value: number): string {
  return String(Math.round(value));
}

export function PlanScreen({ navigation }: TabScreenProps<'Plan'>) {
  const { user } = useSession();

  const [week, setWeek] = useState<PlanWeek | null>(null);
  const [recipes, setRecipes] = useState<RecipeDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dayIndex, setDayIndex] = useState(todayIndex);

  // Meal slot whose "Adicionar receita" picker is open.
  const [pickerMeal, setPickerMeal] = useState<MealSlot | null>(null);
  const [savingMeal, setSavingMeal] = useState<MealSlot | null>(null);

  const [summary, setSummary] = useState<DaySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [generating, setGenerating] = useState(false);
  // US-023 — "Gerar plano por metas (só favoritos)".
  const [generatingDiet, setGeneratingDiet] = useState(false);

  // US-021 "mover" flow — a tap-based stand-in for drag-and-swap (no
  // drag-and-drop library is installed in this project; see the Button
  // below and the mealCard rendering for the rest of this flow). When set,
  // the NEXT tap on any meal slot (any day, filled or empty) completes the
  // swap against this source slot instead of that slot's normal action.
  const [moveSource, setMoveSource] = useState<PlanSlot | null>(null);
  const [swapping, setSwapping] = useState(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([getPlanWeek(), listRecipes()])
      .then(([planWeek, allRecipes]) => {
        setWeek(planWeek);
        setRecipes(allRecipes);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o planejamento.');
      })
      .finally(() => setLoading(false));
  }, []);

  // Reload whenever the tab gains focus (fires on first mount too) — e.g.
  // after creating a recipe straight into a meal slot.
  useEffect(() => navigation.addListener('focus', load), [navigation, load]);

  // US-064 — refetch the plan when another device changes it (see
  // utils/sync.ts's doc comment for the polling-based design).
  useSyncPolling(['plan'], load);

  const recipesById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const day = week?.days[dayIndex];

  // Picker lists: the account's own recipes first, then the rest of the
  // catalog. Recipes unsafe for the account's restrictions never appear.
  const { mine, others, hiddenCount } = useMemo(() => {
    const safe = recipes.filter((r) => r.safety !== 'unsafe');
    return {
      mine: safe.filter((r) => !!user && r.createdByUserId === user.id),
      others: safe.filter((r) => !user || r.createdByUserId !== user.id),
      hiddenCount: recipes.length - safe.length,
    };
  }, [recipes, user]);

  // Per-serving nutrition summed over the selected day's meals.
  useEffect(() => {
    if (!day) return;
    const ids = MEAL_LABELS.map(({ key }) => day[key].recipeId).filter(
      (id): id is string => !!id && recipesById.has(id)
    );
    if (ids.length === 0) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    setSummaryLoading(true);
    Promise.all(ids.map((id) => getNutrition(id)))
      .then((results) => {
        if (cancelled) return;
        setSummary(
          results.reduce<DaySummary>(
            (acc, r) => ({
              calories: acc.calories + r.perServing.calories,
              protein: acc.protein + r.perServing.protein,
              carbs: acc.carbs + r.perServing.carbs,
              fat: acc.fat + r.perServing.fat,
            }),
            { calories: 0, protein: 0, carbs: 0, fat: 0 }
          )
        );
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [day, recipesById]);

  async function assignMeal(meal: MealSlot, recipeId: string | null) {
    if (!day) return;
    setPickerMeal(null);
    setSavingMeal(meal);
    try {
      const updatedDay = await setPlanMeal(day.weekday, meal, recipeId);
      setWeek((prev) =>
        prev ? { ...prev, days: prev.days.map((d) => (d.weekday === updatedDay.weekday ? updatedDay : d)) } : prev
      );
    } catch (err) {
      Alert.alert('Erro no planejamento', err instanceof Error ? err.message : 'Tente novamente.');
    } finally {
      setSavingMeal(null);
    }
  }

  function handleGenerate() {
    Alert.alert(
      'Gerar planejamento automático',
      'Isso substitui as receitas já planejadas para a semana atual por um novo cardápio balanceado. Deseja continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Gerar',
          onPress: async () => {
            setGenerating(true);
            try {
              const result = await generatePlan();
              setWeek(result.week);
              Alert.alert(
                'Planejamento gerado',
                result.message ??
                  (result.unfilledSlots.length === 0
                    ? 'Todas as refeições da semana foram preenchidas.'
                    : `${result.unfilledSlots.length} refeição(ões) não puderam ser preenchidas por falta de receitas viáveis na despensa.`)
              );
            } catch (err) {
              Alert.alert('Erro ao gerar planejamento', err instanceof Error ? err.message : 'Tente novamente.');
            } finally {
              setGenerating(false);
            }
          },
        },
      ]
    );
  }

  // US-023 — builds a week using exclusively the account's favorites, gated
  // on a minimum favorites count server-side (see
  // plan-generate-diet.service.ts). `generated: false` is a normal,
  // expected outcome (not an error) when there aren't enough favorites yet —
  // surfaced via the same info-alert pattern as the regular generator,
  // rather than treated as a failure.
  function handleGenerateDiet() {
    Alert.alert(
      'Gerar plano por metas',
      'Isso monta a semana usando exclusivamente suas receitas favoritas, buscando bater suas metas de calorias e macronutrientes, substituindo o que já estava planejado. Deseja continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Gerar',
          onPress: async () => {
            setGeneratingDiet(true);
            try {
              const result = await generatePlanDiet();
              if (!result.generated) {
                Alert.alert('Favoritos insuficientes', result.message ?? 'Não foi possível gerar o plano por metas.');
                return;
              }
              if (result.week) setWeek(result.week);
              const suggestionText = result.suggestions?.length ? `\n\nSugestões:\n${result.suggestions.join('\n')}` : '';
              Alert.alert(
                'Plano por metas gerado',
                (result.message ?? 'Semana gerada a partir dos seus favoritos.') + suggestionText
              );
            } catch (err) {
              Alert.alert('Erro ao gerar plano por metas', err instanceof Error ? err.message : 'Tente novamente.');
            } finally {
              setGeneratingDiet(false);
            }
          },
        },
      ]
    );
  }

  // Starts "mover" mode from a filled slot's shuffle icon.
  function startMove(slot: PlanSlot) {
    setMoveSource(slot);
  }

  // Completes (or cancels, if the same slot is tapped again) the swap
  // started by `startMove`. `to` can be filled or empty — an empty
  // destination is how "move a meal into an empty slot" works.
  async function performSwap(to: PlanSlot) {
    const from = moveSource;
    if (!from) return;
    setMoveSource(null);
    if (from.weekday === to.weekday && from.meal === to.meal) return; // re-tapped the source: treat as cancel

    setSwapping(true);
    try {
      const updatedWeek = await swapPlanMeals(from, to);
      setWeek(updatedWeek);
    } catch (err) {
      Alert.alert('Erro ao mover refeição', err instanceof Error ? err.message : 'Tente novamente.');
    } finally {
      setSwapping(false);
    }
  }

  function handleCreateRecipe() {
    if (!day || !pickerMeal) return;
    const planSlot = { weekday: day.weekday, meal: pickerMeal };
    setPickerMeal(null);
    navigation.navigate('NewRecipeForm', { planSlot });
  }

  function renderPickerRow(recipe: RecipeDetail) {
    return (
      <Pressable
        key={recipe.id}
        style={styles.pickerRow}
        onPress={() => pickerMeal && assignMeal(pickerMeal, recipe.id)}
      >
        <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} rounded style={styles.pickerThumb} />
        <View style={styles.mealInfo}>
          <Text style={styles.mealTitle} numberOfLines={1}>
            {recipe.title}
          </Text>
          <Text style={styles.mealMeta}>
            {recipe.durationMin} min · {recipe.difficulty}
          </Text>
        </View>
        <Feather name="plus" size={18} color={colors.textTertiary} />
      </Pressable>
    );
  }

  if (loading) {
    return (
      <Screen>
        <View style={styles.centerFill}>
          <ActivityIndicator color={colors.ink} />
        </View>
      </Screen>
    );
  }

  if (error || !week || !day) {
    return (
      <Screen>
        <View style={styles.centerFill}>
          <Text style={styles.errorText}>{error ?? 'Não foi possível carregar o planejamento.'}</Text>
          <Button label="Tentar novamente" style={styles.retry} onPress={load} />
        </View>
      </Screen>
    );
  }

  const pickerLabel = MEAL_LABELS.find((m) => m.key === pickerMeal)?.label ?? '';

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[typography.screenTitle, styles.title]}>Planejamento</Text>
        <Text style={styles.weekLabel}>{week.weekLabel}</Text>

        <Button
          label="Gerar semana automaticamente"
          variant="secondary"
          loading={generating}
          onPress={handleGenerate}
          style={styles.generateButton}
        />

        <Button
          label="Gerar plano por metas (só favoritos)"
          variant="secondary"
          loading={generatingDiet}
          onPress={handleGenerateDiet}
          style={styles.generateButton}
        />

        <Pressable
          style={styles.occasionRow}
          onPress={() => navigation.navigate('OccasionPlan', undefined)}
        >
          <Feather name="gift" size={16} color={colors.ink} />
          <Text style={styles.occasionRowText}>Planejar ocasião especial</Text>
          <Feather name="chevron-right" size={16} color={colors.textTertiary} />
        </Pressable>

        {moveSource && (
          <View style={styles.moveBanner}>
            <Feather name="shuffle" size={14} color={colors.ink} />
            <Text style={styles.moveBannerText}>
              Toque no destino para trocar com {MEAL_LABELS.find((m) => m.key === moveSource.meal)?.label} de{' '}
              {WEEKDAY_NAMES[moveSource.weekday]}.
            </Text>
            <Pressable onPress={() => setMoveSource(null)} hitSlop={8}>
              <Text style={styles.moveBannerCancel}>Cancelar</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.daysRow}>
          {week.days.map((d, index) => {
            const selected = index === dayIndex;
            // US-021 — a day with every slot empty gets its own clear marker,
            // not just three individually-dashed "+ Adicionar receita" cards.
            const dayEmpty = !d.almoco.recipeId && !d.jantar.recipeId && !d.lanche.recipeId;
            return (
              <Pressable key={d.weekday} onPress={() => setDayIndex(index)} style={styles.dayColumn}>
                <Text style={[styles.weekday, selected && styles.weekdaySelected]}>{d.weekday}</Text>
                <View style={[styles.dateCircle, selected && styles.dateCircleSelected]}>
                  <Text style={[styles.dateNumber, selected && styles.dateNumberSelected]}>{d.dateLabel}</Text>
                </View>
                <Text style={styles.dayEmptyNote}>{dayEmpty ? 'vazio' : ' '}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={styles.scheduleRow}
          onPress={() => navigation.navigate('DayPrepSchedule', { weekday: day.weekday })}
        >
          <Feather name="clock" size={14} color={colors.ink} />
          <Text style={styles.scheduleRowText}>Ver cronograma otimizado do dia</Text>
          <Feather name="chevron-right" size={14} color={colors.textTertiary} />
        </Pressable>

        {MEAL_LABELS.map(({ key, label }) => {
          const recipeId = day[key].recipeId;
          const recipe = recipeId ? recipesById.get(recipeId) : undefined;
          const saving = savingMeal === key;
          const thisSlot: PlanSlot = { weekday: day.weekday, meal: key };
          const isMoveSource = !!moveSource && moveSource.weekday === thisSlot.weekday && moveSource.meal === thisSlot.meal;
          const inMoveMode = !!moveSource && !swapping;
          return (
            <View key={key} style={styles.mealBlock}>
              <Text style={styles.mealLabel}>{label.toUpperCase()}</Text>
              {saving || (swapping && isMoveSource) ? (
                <View style={styles.emptyMeal}>
                  <ActivityIndicator color={colors.ink} />
                </View>
              ) : recipe ? (
                <Pressable
                  style={[styles.mealCard, isMoveSource && styles.mealCardMoveSource]}
                  disabled={swapping}
                  onPress={() =>
                    inMoveMode
                      ? performSwap(thisSlot)
                      : navigation.navigate('RecipeDetail', { recipeId: recipe.id })
                  }
                >
                  <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} rounded style={styles.mealThumb} />
                  <View style={styles.mealInfo}>
                    <Text style={styles.mealTitle}>{recipe.title}</Text>
                    <Text style={styles.mealMeta}>
                      {recipe.durationMin} min · {recipe.difficulty}
                    </Text>
                  </View>
                  {inMoveMode ? (
                    <Text style={styles.moveTargetHint}>{isMoveSource ? 'origem' : 'trocar aqui'}</Text>
                  ) : (
                    <>
                      <Pressable onPress={() => setPickerMeal(key)} hitSlop={8} style={styles.mealAction}>
                        <Feather name="refresh-cw" size={16} color={colors.textSecondary} />
                      </Pressable>
                      <Pressable onPress={() => assignMeal(key, null)} hitSlop={8} style={styles.mealAction}>
                        <Feather name="x" size={18} color={colors.textSecondary} />
                      </Pressable>
                      {/* "mover" (move/swap) — tap-based stand-in for drag-and-swap (US-021); see PlanScreen's moveSource state doc comment. */}
                      <Pressable onPress={() => startMove(thisSlot)} hitSlop={8} style={styles.mealAction}>
                        <Feather name="shuffle" size={16} color={colors.textSecondary} />
                      </Pressable>
                    </>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  style={[styles.emptyMeal, inMoveMode && styles.emptyMealTarget]}
                  disabled={swapping}
                  onPress={() => (inMoveMode ? performSwap(thisSlot) : setPickerMeal(key))}
                >
                  <Text style={styles.emptyMealText}>
                    {inMoveMode ? 'Toque para mover aqui' : '+ Adicionar receita'}
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}

        <View style={styles.summary}>
          <View style={styles.summaryHeader}>
            <Text style={styles.mealLabel}>RESUMO NUTRICIONAL DO DIA</Text>
            {summaryLoading ? (
              <ActivityIndicator color={colors.ink} />
            ) : (
              <Text style={styles.summaryKcal}>{summary ? `${formatAmount(summary.calories)} kcal` : '—'}</Text>
            )}
          </View>
          {summary ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryItem}>Proteínas {formatAmount(summary.protein)} g</Text>
              <Text style={styles.summaryItem}>Carboidratos {formatAmount(summary.carbs)} g</Text>
              <Text style={styles.summaryItem}>Gorduras {formatAmount(summary.fat)} g</Text>
            </View>
          ) : (
            !summaryLoading && (
              <Text style={styles.summaryEmpty}>Adicione receitas ao dia para ver o resumo (valores por porção).</Text>
            )
          )}
        </View>

        <Button
          label="Gerar lista de compras"
          style={styles.cta}
          onPress={() => navigation.navigate('ShoppingList')}
        />
      </ScrollView>

      <Modal visible={!!pickerMeal} transparent animationType="slide" onRequestClose={() => setPickerMeal(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerMeal(null)} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>
            {pickerLabel} · {WEEKDAY_NAMES[day.weekday]}
          </Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>Adicionar receita</Text>

          <Pressable style={styles.createRow} onPress={handleCreateRecipe}>
            <View style={styles.createIcon}>
              <Feather name="plus" size={18} color={colors.white} />
            </View>
            <View style={styles.mealInfo}>
              <Text style={styles.mealTitle}>Criar nova receita</Text>
              <Text style={styles.mealMeta}>Ela já entra neste {pickerLabel.toLowerCase()} ao salvar</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textTertiary} />
          </Pressable>

          <ScrollView
            style={styles.pickerList}
            contentContainerStyle={styles.pickerListContent}
            showsVerticalScrollIndicator
            nestedScrollEnabled
          >
            <Text style={styles.pickerSection}>MINHAS RECEITAS</Text>
            {mine.length > 0 ? (
              mine.map(renderPickerRow)
            ) : (
              <Text style={styles.pickerEmpty}>Você ainda não criou nenhuma receita.</Text>
            )}
            {others.length > 0 && (
              <>
                <Text style={[styles.pickerSection, styles.pickerSectionSpacing]}>OUTRAS RECEITAS DO APP</Text>
                {others.map(renderPickerRow)}
              </>
            )}
            {hiddenCount > 0 && (
              <View style={styles.hiddenNote}>
                <Feather name="shield" size={14} color={colors.textSecondary} />
                <Text style={styles.hiddenNoteText}>
                  {hiddenCount === 1
                    ? '1 receita foi ocultada por não ser segura para as suas restrições alimentares.'
                    : `${hiddenCount} receitas foram ocultadas por não serem seguras para as suas restrições alimentares.`}{' '}
                  Você pode ajustar as restrições no Perfil.
                </Text>
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.l },
  errorText: { fontSize: 15, color: colors.textSecondary, textAlign: 'center' },
  retry: { marginTop: spacing.l, paddingHorizontal: spacing.xl },
  title: { marginTop: spacing.s },
  weekLabel: { fontSize: 14, color: colors.textSecondary, marginTop: spacing.xs, marginBottom: spacing.l },
  generateButton: { marginBottom: spacing.l },
  occasionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.m,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    marginBottom: spacing.l,
  },
  occasionRowText: { flex: 1, fontSize: 14, fontWeight: '500', color: colors.ink },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    marginBottom: spacing.m,
  },
  scheduleRowText: { flex: 1, fontSize: 13, color: colors.ink, fontWeight: '500' },
  moveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    backgroundColor: colors.placeholder,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.l,
  },
  moveBannerText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.ink },
  moveBannerCancel: { fontSize: 12, fontWeight: '700', color: colors.ink },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
    paddingBottom: spacing.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  dayColumn: { alignItems: 'center', gap: spacing.s },
  weekday: { fontSize: 11, color: colors.textTertiary, fontWeight: '600' },
  weekdaySelected: { color: colors.ink },
  dateCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCircleSelected: { backgroundColor: colors.black },
  dateNumber: { fontSize: 15, color: colors.ink, fontWeight: '600' },
  dateNumberSelected: { color: colors.white },
  dayEmptyNote: { fontSize: 9, color: colors.textTertiary, marginTop: 2 },
  mealBlock: { marginBottom: spacing.xl },
  mealLabel: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.m,
  },
  mealCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.m,
  },
  mealThumb: { width: 56, height: 56, borderRadius: radii.s, marginRight: spacing.m },
  mealInfo: { flex: 1 },
  mealTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  mealMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  mealAction: { padding: spacing.s, marginLeft: spacing.xs },
  mealCardMoveSource: { borderColor: colors.black, borderWidth: 2 },
  moveTargetHint: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  emptyMeal: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: radii.m,
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  emptyMealTarget: { borderColor: colors.black, borderStyle: 'solid' },
  emptyMealText: { fontSize: 14, color: colors.textTertiary },
  summary: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    paddingTop: spacing.l,
    marginBottom: spacing.xl,
  },
  summaryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryKcal: { fontSize: 15, fontWeight: '700', color: colors.ink },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.m },
  summaryItem: { fontSize: 13, color: colors.textSecondary },
  summaryEmpty: { fontSize: 13, color: colors.textTertiary, marginTop: spacing.s },
  cta: { marginTop: spacing.s },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radii.l,
    borderTopRightRadius: radii.l,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.s,
    paddingBottom: spacing.xl,
    maxHeight: '80%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: spacing.l,
  },
  sheetTitle: { marginTop: spacing.xs, marginBottom: spacing.l },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.l,
  },
  createIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.round,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.m,
  },
  // flexShrink lets the list fit inside the sheet's maxHeight and scroll,
  // instead of growing past the screen and being cut off.
  pickerList: { flexGrow: 0, flexShrink: 1 },
  pickerListContent: { paddingBottom: spacing.l },
  hiddenNote: {
    flexDirection: 'row',
    gap: spacing.s,
    marginTop: spacing.l,
    padding: spacing.m,
    borderRadius: radii.m,
    backgroundColor: colors.placeholder,
  },
  hiddenNoteText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.textSecondary },
  pickerSection: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  pickerSectionSpacing: { marginTop: spacing.l },
  pickerEmpty: { fontSize: 13, color: colors.textSecondary, paddingVertical: spacing.s },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  pickerThumb: { width: 44, height: 44, borderRadius: radii.s, marginRight: spacing.m },
});
