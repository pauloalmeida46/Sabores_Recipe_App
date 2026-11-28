import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, Button, FormField, SelectableRow, IconCircleButton, Placeholder } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import {
  createOccasion,
  deleteOccasion,
  getOccasion,
  updateOccasion,
  OccasionDetail,
} from '../api/occasions';
import { listRecipes, RecipeDetail } from '../api/recipes';
import { checkCompatibility, CompatibilityResult } from '../api/plan';

/** Every distinct unordered pair from a list of recipe ids (US-026 checks pairs, not the whole menu at once). */
function distinctPairs(ids: string[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      pairs.push([ids[i], ids[j]]);
    }
  }
  return pairs;
}

/**
 * US-022 — a single screen covering both the create form (no `occasionId`
 * param) and the detail view (existing `occasionId`). On successful create,
 * the screen switches into detail mode in place (via `navigation.setParams`)
 * instead of a second navigation — the just-created plan's id becomes
 * available immediately from the create response.
 */
export function OccasionPlanScreen({ navigation, route }: RootScreenProps<'OccasionPlan'>) {
  const occasionId = route.params?.occasionId;

  // --- Create-mode form state ----------------------------------------------
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [guestCountInput, setGuestCountInput] = useState('8');
  const [selectedRecipeIds, setSelectedRecipeIds] = useState<string[]>([]);
  const [recipes, setRecipes] = useState<RecipeDetail[]>([]);
  const [recipesLoading, setRecipesLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (occasionId) return; // only the create form needs the full recipe catalog
    listRecipes()
      .then((all) => setRecipes(all.filter((r) => r.safety !== 'unsafe')))
      .catch(() => setRecipes([]))
      .finally(() => setRecipesLoading(false));
  }, [occasionId]);

  function toggleRecipe(id: string) {
    setSelectedRecipeIds((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]));
  }

  async function handleCreate() {
    setFormError(null);
    const guestCount = Number(guestCountInput);
    if (!title.trim()) {
      setFormError('Dê um título ao evento (ex.: "Jantar de Natal").');
      return;
    }
    if (!eventDate.trim()) {
      setFormError('Informe a data do evento (AAAA-MM-DD).');
      return;
    }
    if (!guestCount || guestCount <= 0) {
      setFormError('O número de convidados deve ser maior que zero.');
      return;
    }
    if (selectedRecipeIds.length === 0) {
      setFormError('Selecione ao menos uma receita para o cardápio.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await createOccasion({ title: title.trim(), eventDate: eventDate.trim(), guestCount, recipeIds: selectedRecipeIds });
      setDetail(result);
      navigation.setParams({ occasionId: result.occasion.id });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível criar o plano de ocasião.');
    } finally {
      setSubmitting(false);
    }
  }

  // --- Detail-mode state -----------------------------------------------------
  const [detail, setDetail] = useState<OccasionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(!!occasionId);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [guestCountDraft, setGuestCountDraft] = useState<number | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [compatibilityResults, setCompatibilityResults] = useState<CompatibilityResult[]>([]);
  const [compatibilityLoading, setCompatibilityLoading] = useState(false);

  // Adding/removing recipes from an ALREADY-SAVED occasion — the catalog is
  // only fetched on demand here (tapping "Adicionar receita"), unlike the
  // create form above which always needs it. Fixes a real gap: before this,
  // an existing occasion's menu could only be viewed or deleted entirely,
  // never edited — the create form was the only place that ever loaded the
  // catalog to pick from.
  const [menuUpdating, setMenuUpdating] = useState(false);
  const [addingRecipe, setAddingRecipe] = useState(false);
  const [catalog, setCatalog] = useState<RecipeDetail[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  function openRecipePicker() {
    setAddingRecipe(true);
    if (catalog.length > 0) return;
    setCatalogLoading(true);
    listRecipes()
      .then((all) => setCatalog(all.filter((r) => r.safety !== 'unsafe')))
      .catch(() => setCatalog([]))
      .finally(() => setCatalogLoading(false));
  }

  function addRecipeToMenu(recipeId: string) {
    if (!occasionId || !detail) return;
    setMenuUpdating(true);
    updateOccasion(occasionId, { recipeIds: [...detail.occasion.recipeIds, recipeId] })
      .then((result) => {
        setDetail(result);
        setAddingRecipe(false);
      })
      .catch((err) => Alert.alert('Erro ao adicionar receita', err instanceof Error ? err.message : 'Tente novamente.'))
      .finally(() => setMenuUpdating(false));
  }

  function removeRecipeFromMenu(recipeId: string) {
    if (!occasionId || !detail) return;
    setMenuUpdating(true);
    updateOccasion(occasionId, { recipeIds: detail.occasion.recipeIds.filter((id) => id !== recipeId) })
      .then(setDetail)
      .catch((err) => Alert.alert('Erro ao remover receita', err instanceof Error ? err.message : 'Tente novamente.'))
      .finally(() => setMenuUpdating(false));
  }

  useEffect(() => {
    if (!occasionId) return;
    setDetailLoading(true);
    setDetailError(null);
    getOccasion(occasionId)
      .then((result) => {
        setDetail(result);
        setGuestCountDraft(result.occasion.guestCount);
      })
      .catch((err) => setDetailError(err instanceof Error ? err.message : 'Não foi possível carregar o plano.'))
      .finally(() => setDetailLoading(false));
  }, [occasionId]);

  // Debounced re-fetch whenever the guest count is edited inline — this is
  // what makes "recalcular tudo ao alterar o número de convidados" visible:
  // every PATCH response recomputes scaling/prep schedule server-side fresh.
  useEffect(() => {
    if (!occasionId || guestCountDraft === null || !detail) return;
    if (guestCountDraft === detail.occasion.guestCount) return;
    if (guestCountDraft <= 0) return;
    let cancelled = false;
    setRecalculating(true);
    const timeout = setTimeout(() => {
      updateOccasion(occasionId, { guestCount: guestCountDraft })
        .then((result) => {
          if (!cancelled) setDetail(result);
        })
        .catch((err) => {
          if (!cancelled) Alert.alert('Erro ao recalcular', err instanceof Error ? err.message : 'Tente novamente.');
        })
        .finally(() => {
          if (!cancelled) setRecalculating(false);
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [guestCountDraft, occasionId, detail]);

  // US-026 — check every pair of recipes in this occasion's menu for
  // equipment conflicts (e.g. two needing the oven at once). Keyed off the
  // JOINED ids (a stable string), not the array itself — `detail` gets a
  // brand-new `recipeIds` array reference on every guest-count PATCH even
  // when the recipes themselves didn't change, and compatibility only
  // depends on WHICH recipes are in the menu, not on portion sizes.
  const recipeIdsKey = (detail?.occasion.recipeIds ?? []).join(',');
  useEffect(() => {
    const ids = recipeIdsKey ? recipeIdsKey.split(',') : [];
    const pairs = distinctPairs(ids);
    if (pairs.length === 0) {
      setCompatibilityResults([]);
      return;
    }
    let cancelled = false;
    setCompatibilityLoading(true);
    Promise.all(pairs.map(([a, b]) => checkCompatibility(a, b)))
      .then((results) => {
        if (!cancelled) setCompatibilityResults(results);
      })
      .catch(() => {
        if (!cancelled) setCompatibilityResults([]);
      })
      .finally(() => {
        if (!cancelled) setCompatibilityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [recipeIdsKey]);

  function handleDelete() {
    if (!occasionId) return;
    Alert.alert('Excluir plano', 'Tem certeza que deseja excluir este plano de ocasião?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          deleteOccasion(occasionId)
            .then(() => navigation.goBack())
            .catch((err) => Alert.alert('Erro ao excluir', err instanceof Error ? err.message : 'Tente novamente.'));
        },
      },
    ]);
  }

  const selectedRecipesPreview = useMemo(
    () => recipes.filter((r) => selectedRecipeIds.includes(r.id)),
    [recipes, selectedRecipeIds]
  );

  if (occasionId) {
    if (detailLoading) {
      return (
        <Screen>
          <View style={styles.centerFill}>
            <ActivityIndicator color={colors.ink} />
          </View>
        </Screen>
      );
    }
    if (detailError || !detail) {
      return (
        <Screen>
          <View style={styles.header}>
            <IconCircleButton onPress={() => navigation.goBack()}>
              <Feather name="chevron-left" size={20} color={colors.ink} />
            </IconCircleButton>
          </View>
          <View style={styles.centerFill}>
            <Text style={styles.errorText}>{detailError ?? 'Plano não encontrado.'}</Text>
          </View>
        </Screen>
      );
    }

    const prepScheduleWithTitles = detail.prepSchedule.map((entry) => ({
      ...entry,
      titles: entry.recipeIds.map((id) => detail.scaledRecipes.find((r) => r.recipeId === id)?.title ?? id),
    }));

    return (
      <Screen>
        <View style={styles.header}>
          <IconCircleButton onPress={() => navigation.goBack()}>
            <Feather name="chevron-left" size={20} color={colors.ink} />
          </IconCircleButton>
          <IconCircleButton onPress={handleDelete}>
            <Feather name="trash-2" size={17} color={colors.danger} />
          </IconCircleButton>
        </View>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={typography.eyebrow}>{detail.occasion.eventDate}</Text>
          <Text style={[typography.screenTitle, styles.title]}>{detail.occasion.title}</Text>

          <View style={styles.guestRow}>
            <Text style={styles.guestLabel}>CONVIDADOS</Text>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => setGuestCountDraft((v) => Math.max(1, (v ?? detail.occasion.guestCount) - 1))}
                style={styles.stepperButton}
              >
                <Text style={styles.stepperText}>–</Text>
              </Pressable>
              <Text style={styles.stepperValue}>{guestCountDraft ?? detail.occasion.guestCount}</Text>
              <Pressable
                onPress={() => setGuestCountDraft((v) => (v ?? detail.occasion.guestCount) + 1)}
                style={styles.stepperButton}
              >
                <Text style={styles.stepperText}>+</Text>
              </Pressable>
            </View>
            {recalculating && <ActivityIndicator color={colors.ink} style={styles.recalcSpinner} />}
          </View>

          <Text style={styles.sectionLabel}>RECEITAS DO CARDÁPIO</Text>
          {detail.scaledRecipes.length === 0 && <Text style={styles.emptyHint}>Nenhuma receita no cardápio ainda.</Text>}
          {detail.scaledRecipes.map((r) => (
            <View key={r.recipeId} style={styles.menuRecipeRow}>
              <Text style={styles.menuRecipeTitle}>{r.title}</Text>
              <Pressable onPress={() => removeRecipeFromMenu(r.recipeId)} disabled={menuUpdating} hitSlop={8}>
                <Feather name="x" size={16} color={colors.textTertiary} />
              </Pressable>
            </View>
          ))}
          {!addingRecipe && (
            <Pressable onPress={openRecipePicker} style={styles.addRecipeRow} disabled={menuUpdating}>
              <Feather name="plus" size={16} color={colors.ink} />
              <Text style={styles.addRecipeText}>Adicionar receita</Text>
            </Pressable>
          )}
          {addingRecipe && (
            <View style={styles.recipePicker}>
              {catalogLoading ? (
                <ActivityIndicator color={colors.ink} style={styles.spinner} />
              ) : (
                catalog
                  .filter((r) => !detail.occasion.recipeIds.includes(r.id))
                  .map((recipe) => (
                    <View key={recipe.id} style={styles.pickerRow}>
                      <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} coverBucket={recipe.coverBucket} rounded style={styles.pickerThumb} />
                      <View style={styles.pickerInfo}>
                        <SelectableRow
                          label={recipe.title}
                          selected={false}
                          onPress={() => addRecipeToMenu(recipe.id)}
                        />
                      </View>
                    </View>
                  ))
              )}
              <Pressable onPress={() => setAddingRecipe(false)} style={styles.cancelPickerRow}>
                <Text style={styles.emptyHint}>Cancelar</Text>
              </Pressable>
            </View>
          )}

          <Text style={[styles.sectionLabel, styles.sectionSpacing]}>CRONOGRAMA DE PREPARO</Text>
          {prepScheduleWithTitles.length === 0 ? (
            <Text style={styles.emptyHint}>Nenhuma receita no cardápio ainda.</Text>
          ) : (
            prepScheduleWithTitles.map((entry) => (
              <View key={entry.daysBefore} style={styles.prepBucket}>
                <Text style={styles.prepBucketLabel}>
                  {entry.daysBefore === 0 ? 'No dia do evento' : `${entry.daysBefore} dia(s) antes`}
                </Text>
                {entry.titles.map((t, i) => (
                  <Text key={`${entry.daysBefore}-${i}`} style={styles.prepBucketItem}>
                    • {t}
                  </Text>
                ))}
              </View>
            ))
          )}

          <Text style={[styles.sectionLabel, styles.sectionSpacing]}>COMPATIBILIDADE ENTRE AS RECEITAS</Text>
          {compatibilityLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
          {!compatibilityLoading && detail.occasion.recipeIds.length < 2 && (
            <Text style={styles.emptyHint}>Adicione pelo menos duas receitas ao cardápio para verificar conflitos.</Text>
          )}
          {!compatibilityLoading &&
            compatibilityResults.map((result, i) => (
              <View key={i} style={styles.compatRow}>
                <Feather
                  name={result.compatible ? 'check-circle' : 'alert-triangle'}
                  size={16}
                  color={result.compatible ? colors.success : colors.danger}
                />
                <View style={styles.compatInfo}>
                  <Text style={styles.compatTitle}>
                    {result.recipeATitle} + {result.recipeBTitle}
                  </Text>
                  <Text style={result.compatible ? styles.emptyHint : styles.warningText}>
                    {result.compatible
                      ? 'Sem conflitos relevantes de equipamento.'
                      : result.suggestion}
                  </Text>
                </View>
              </View>
            ))}

          <Text style={[styles.sectionLabel, styles.sectionSpacing]}>INGREDIENTES (PARA {detail.occasion.guestCount} CONVIDADOS)</Text>
          {detail.scaledRecipes.length === 0 ? (
            <Text style={styles.emptyHint}>Nenhuma receita no cardápio ainda.</Text>
          ) : (
            detail.scaledRecipes.map((r) => (
              <View key={r.recipeId} style={styles.recipeBlock}>
                <Text style={styles.recipeBlockTitle}>{r.title}</Text>
                {!!r.warning && <Text style={styles.warningText}>{r.warning}</Text>}
                {r.scaledIngredients.map((ing, i) => (
                  <Text key={ing.id ?? i} style={styles.ingredientText}>
                    {ing.quantity} {ing.unit} {ing.name}
                  </Text>
                ))}
              </View>
            ))
          )}
        </ScrollView>
      </Screen>
    );
  }

  // --- Create form -----------------------------------------------------------
  return (
    <Screen>
      <View style={styles.header}>
        <IconCircleButton onPress={() => navigation.goBack()}>
          <Feather name="chevron-left" size={20} color={colors.ink} />
        </IconCircleButton>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[typography.screenTitle, styles.title]}>Planejar ocasião especial</Text>
        <Text style={styles.subtitle}>
          Monte o cardápio do evento — as quantidades e o cronograma de preparo são calculados automaticamente para o
          número de convidados.
        </Text>

        <FormField label="Título do evento" value={title} onChangeText={setTitle} placeholder="ex.: Jantar de Natal" />
        <FormField
          label="Data do evento (AAAA-MM-DD)"
          value={eventDate}
          onChangeText={setEventDate}
          placeholder="2026-12-24"
        />

        <Text style={styles.guestLabel}>CONVIDADOS</Text>
        <TextInput
          value={guestCountInput}
          onChangeText={setGuestCountInput}
          keyboardType="number-pad"
          style={styles.guestInput}
        />

        <Text style={[styles.sectionLabel, styles.sectionSpacing]}>RECEITAS DO CARDÁPIO</Text>
        {recipesLoading ? (
          <ActivityIndicator color={colors.ink} style={styles.spinner} />
        ) : (
          recipes.map((recipe) => (
            <View key={recipe.id} style={styles.pickerRow}>
              <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} coverBucket={recipe.coverBucket} rounded style={styles.pickerThumb} />
              <View style={styles.pickerInfo}>
                <SelectableRow
                  label={recipe.title}
                  selected={selectedRecipeIds.includes(recipe.id)}
                  onPress={() => toggleRecipe(recipe.id)}
                />
              </View>
            </View>
          ))
        )}

        {selectedRecipeIds.length > 0 && (
          <Text style={styles.emptyHint}>{selectedRecipesPreview.length} receita(s) selecionada(s).</Text>
        )}

        {!!formError && <Text style={styles.warningText}>{formError}</Text>}

        <Button label="Criar plano de ocasião" loading={submitting} onPress={handleCreate} style={styles.cta} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.l, paddingTop: spacing.s },
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.l },
  errorText: { fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
  title: { marginTop: spacing.s },
  subtitle: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginTop: spacing.s, marginBottom: spacing.l },
  guestLabel: { fontSize: 11, letterSpacing: 1, fontWeight: '600', color: colors.textTertiary, marginBottom: spacing.s },
  guestInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    height: 52,
    fontSize: 15,
    color: colors.ink,
    marginBottom: spacing.l,
  },
  guestRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.l, marginBottom: spacing.xl, gap: spacing.m },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    overflow: 'hidden',
  },
  stepperButton: { paddingHorizontal: spacing.m, paddingVertical: spacing.s },
  stepperText: { fontSize: 18, color: colors.ink },
  stepperValue: { fontSize: 16, fontWeight: '700', color: colors.ink, paddingHorizontal: spacing.s },
  recalcSpinner: { marginLeft: spacing.s },
  sectionLabel: { fontSize: 11, letterSpacing: 1, fontWeight: '600', color: colors.textTertiary, marginBottom: spacing.s },
  sectionSpacing: { marginTop: spacing.xl },
  emptyHint: { fontSize: 13, color: colors.textTertiary, marginTop: spacing.s },
  prepBucket: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.m,
  },
  prepBucketLabel: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: spacing.xs },
  prepBucketItem: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  recipeBlock: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    paddingVertical: spacing.m,
  },
  recipeBlockTitle: { fontSize: 15, fontWeight: '600', color: colors.ink, marginBottom: spacing.xs },
  warningText: { fontSize: 12, color: colors.danger, marginTop: spacing.xs, marginBottom: spacing.xs, lineHeight: 17 },
  ingredientText: { fontSize: 14, color: colors.ink, marginTop: 2 },
  pickerRow: { flexDirection: 'row', alignItems: 'center' },
  pickerThumb: { width: 36, height: 36, borderRadius: radii.s, marginRight: spacing.s },
  pickerInfo: { flex: 1 },
  menuRecipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  menuRecipeTitle: { fontSize: 14, color: colors.ink, flex: 1, marginRight: spacing.s },
  addRecipeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingVertical: spacing.m },
  addRecipeText: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  recipePicker: { borderWidth: 1, borderColor: colors.border, borderRadius: radii.m, padding: spacing.m, marginBottom: spacing.m },
  cancelPickerRow: { alignItems: 'center', paddingTop: spacing.s },
  spinner: { marginVertical: spacing.l },
  cta: { marginTop: spacing.xl },
  compatRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s, marginBottom: spacing.m },
  compatInfo: { flex: 1 },
  compatTitle: { fontSize: 13, fontWeight: '600', color: colors.ink, marginBottom: 2 },
});
