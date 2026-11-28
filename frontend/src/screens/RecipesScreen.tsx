import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { Screen, RecipeListItem, Chip, SelectableRow, FormField, Button } from '../components';
import { Recipe } from '../data/types';
import { colors, radii, spacing, typography } from '../theme';
import { TabScreenProps } from '../navigation/types';
import { RecipeDetail, getSuggestions, searchRecipes } from '../api/recipes';
import { getProfile } from '../api/profile';
import type { EquipmentItem } from '../api/profile';
import { getTechniques, Technique } from '../api/techniques';
import { normalize as normalizeLabel } from '../utils/allergens';
import { parseVoiceIntent } from '../utils/voiceIntent';
import { Season, seasonForLocation } from '../utils/season';

const QUICK_FILTERS = ['Todas', 'Minhas receitas', 'Rápidas', 'Modo rápido', 'Vegetariano', 'Sem glúten', 'Bebidas'] as const;
const PREP_TIMES = ['Até 15 minutos', 'Até 30 minutos', 'Até 1 hora', 'Sem limite'];
// Fixed a pre-existing mock bug: the backend's real `Recipe.difficulty` enum is
// 'Fácil' | 'Intermediário' | 'Avançado' — 'Iniciante' never matched any real
// recipe. (Skill level elsewhere, e.g. ProfileScreen, is a different concept
// and correctly stays 'Iniciante'/'Intermediário'/'Avançado'.)
const DIFFICULTIES = ['Fácil', 'Intermediário', 'Avançado'];
const DIETS = ['Vegetariano', 'Vegano', 'Sem glúten', 'Baixo carboidrato'];

const PREP_TIME_TO_MAX_DURATION: Record<string, number | undefined> = {
  'Até 15 minutos': 15,
  'Até 30 minutos': 30,
  'Até 1 hora': 60,
  'Sem limite': undefined,
};

// US-019: strictly-under-15-minutes, per the task's note that the backend's
// `maxDurationMin` semantics are "<=" — 14 gives "< 15".
const QUICK_MODE_MAX_DURATION_MIN = 14;

/** Adapts a backend search result into the local `Recipe` shape the existing list item expects.
 * `ingredients`/`steps`/`nutrition` aren't rendered in this context, so they're left empty here
 * (same pattern as HomeScreen's `toDisplayRecipe`). Search results don't carry pantry-match info,
 * so `pantryHave`/`pantryTotal` are left at 0 — the caller passes an explicit `subtitle` to
 * `RecipeListItem` instead of letting it fall back to its (here, misleading) pantry badge. */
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

export function RecipesScreen({ navigation }: TabScreenProps<'Recipes'>) {
  // Re-run the search when the tab regains focus, so recipes created, edited
  // or deleted elsewhere are reflected.
  const [reloadKey, setReloadKey] = useState(0);
  const firstFocus = useRef(true);
  useEffect(() => {
    return navigation.addListener('focus', () => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      setReloadKey((k) => k + 1);
    });
  }, [navigation]);

  const [query, setQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<(typeof QUICK_FILTERS)[number]>('Todas');
  const [showFilters, setShowFilters] = useState(false);
  const [prepTime, setPrepTime] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<string | null>(null);
  const [diets, setDiets] = useState<string[]>([]);
  const [highlightIngredient, setHighlightIngredient] = useState('');
  const [excludeIngredient, setExcludeIngredient] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<RecipeDetail[]>([]);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [emptySuggestion, setEmptySuggestion] = useState<string | undefined>(undefined);

  // US-018: equipment filter is computed CLIENT-SIDE (see header comment near
  // `applyEquipmentFilter`) from the account's profile, reloaded whenever the
  // screen regains focus so toggling equipment in ProfileScreen is reflected.
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [equipmentOnly, setEquipmentOnly] = useState(false);
  const loadEquipment = useCallback(() => {
    getProfile()
      .then((profile) => setEquipment(profile.equipment))
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadEquipment();
    return navigation.addListener('focus', loadEquipment);
  }, [navigation, loadEquipment]);

  const ownedEquipmentSet = useMemo(
    () => new Set(equipment.filter((e) => e.active).map((e) => normalizeLabel(e.label))),
    [equipment]
  );

  /**
   * US-018: the backend's `equipment` search param means "recipe requires ALL
   * of these" (see search.service.ts's header comment) — the wrong semantic
   * for "what can I make with what I own". This filters the already-fetched
   * results down to recipes whose `equipmentNeeded` is a SUBSET of the
   * account's active equipment, entirely client-side.
   */
  const applyEquipmentFilter = useCallback(
    (list: RecipeDetail[]) => {
      if (!equipmentOnly) return list;
      return list.filter((r) => r.equipmentNeeded.every((eq) => ownedEquipmentSet.has(normalizeLabel(eq))));
    },
    [equipmentOnly, ownedEquipmentSet]
  );

  // US-069: technique chips, entry point into TechniqueDetailScreen.
  const [techniques, setTechniques] = useState<Technique[]>([]);
  useEffect(() => {
    getTechniques()
      .then((result) => setTechniques(result.techniques))
      .catch(() => setTechniques([]));
  }, []);

  const toggleDiet = (diet: string) => {
    setDiets((prev) => (prev.includes(diet) ? prev.filter((d) => d !== diet) : [...prev, diet]));
  };

  // The backend's `diet` search param only accepts a SINGLE value (see
  // api/recipes.ts's SearchRecipesParams / the backend's SearchParams type),
  // but this screen has two diet-ish controls: the quick-filter chips and the
  // advanced panel's multi-select DIETS checkboxes. Coherent rule used here:
  // the advanced panel wins when it has a selection (and only its FIRST
  // checked item is actually sent — checking more than one doesn't narrow the
  // search further, it's a real backend contract limitation, not something
  // worked around by calling the API multiple times); otherwise, if the quick
  // filter itself is a diet-like option ('Vegetariano'/'Sem glúten'), that's
  // used as the single diet param.
  const dietParam = useMemo(() => {
    if (diets.length > 0) return diets[0];
    if (quickFilter === 'Vegetariano' || quickFilter === 'Sem glúten') return quickFilter;
    return undefined;
  }, [diets, quickFilter]);

  // Similarly, both the quick filter ('Rápidas' → 20 min, matching the old
  // mock threshold) and the advanced panel's prepTime selector feed the same
  // single `maxDurationMin` param. The advanced (more specific) selection
  // wins when set; otherwise the quick filter's threshold applies.
  const maxDurationMin = useMemo(() => {
    if (prepTime) return PREP_TIME_TO_MAX_DURATION[prepTime];
    if (quickFilter === 'Rápidas') return 20;
    return undefined;
  }, [prepTime, quickFilter]);

  const isQuickMode = quickFilter === 'Modo rápido';

  useEffect(() => {
    // US-019's "Modo rápido" has its own dedicated effect below (different
    // fetch shape and sorting) — skip the generic search while it's active.
    if (isQuickMode) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const timeout = setTimeout(() => {
      searchRecipes({
        q: query.trim() || undefined,
        maxDurationMin,
        difficulty: difficulty ?? undefined,
        diet: dietParam,
        highlightIngredient: highlightIngredient.trim() || undefined,
        excludeIngredient: excludeIngredient.trim() || undefined,
        mine: quickFilter === 'Minhas receitas',
        // US-068 — 'Bebidas' shows ONLY drink recipes; every other quick filter leaves category unset (comida + bebida together).
        category: quickFilter === 'Bebidas' ? 'bebida' : undefined,
      })
        .then((result) => {
          setResults(result.results);
          if (result.results.length === 0) {
            setEmptyMessage(result.message ?? 'Nenhuma receita encontrada com esses filtros.');
            setEmptySuggestion(result.suggestion);
          } else {
            setEmptyMessage(null);
            setEmptySuggestion(undefined);
          }
        })
        .catch((err) => {
          setResults([]);
          setEmptyMessage(null);
          setEmptySuggestion(undefined);
          setError(err instanceof Error ? err.message : 'Não foi possível buscar receitas.');
        })
        .finally(() => setLoading(false));
    }, 300);

    return () => clearTimeout(timeout);
  }, [query, quickFilter, maxDurationMin, difficulty, dietParam, highlightIngredient, excludeIngredient, reloadKey, isQuickMode]);

  // US-019: "Modo rápido" — recipes under 15 min, ranked by (1) fewest
  // missing pantry ingredients then (2) fewest equipmentNeeded items. Pantry
  // match data comes from `getSuggestions()` (already pantry/safety-aware);
  // a quick recipe that doesn't appear in its viable list (e.g. unsafe for
  // the account's restrictions, or needing too many extra items) sorts after
  // everything that does, ordered only by equipment count.
  const [quickResults, setQuickResults] = useState<RecipeDetail[]>([]);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickEmptyMessage, setQuickEmptyMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isQuickMode) return;
    let cancelled = false;
    setQuickLoading(true);
    setQuickError(null);
    Promise.all([searchRecipes({ maxDurationMin: QUICK_MODE_MAX_DURATION_MIN }), getSuggestions()])
      .then(([searchResult, suggestions]) => {
        if (cancelled) return;
        const missingByRecipeId = new Map(
          suggestions.suggestions.map((s) => [s.recipe.id, s.missingIngredients.length])
        );
        const sorted = [...searchResult.results].sort((a, b) => {
          const missingA = missingByRecipeId.get(a.id) ?? Infinity;
          const missingB = missingByRecipeId.get(b.id) ?? Infinity;
          if (missingA !== missingB) return missingA - missingB;
          return a.equipmentNeeded.length - b.equipmentNeeded.length;
        });
        setQuickResults(sorted);
        setQuickEmptyMessage(sorted.length === 0 ? 'Nenhuma receita rápida disponível agora.' : null);
      })
      .catch((err) => {
        if (cancelled) return;
        setQuickResults([]);
        setQuickEmptyMessage(null);
        setQuickError(err instanceof Error ? err.message : 'Não foi possível carregar o modo rápido.');
      })
      .finally(() => {
        if (!cancelled) setQuickLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isQuickMode, reloadKey]);

  const effectiveResults = isQuickMode ? quickResults : results;
  const effectiveLoading = isQuickMode ? quickLoading : loading;
  const effectiveError = isQuickMode ? quickError : error;
  const effectiveEmptyMessage = isQuickMode ? quickEmptyMessage : emptyMessage;
  const effectiveEmptySuggestion = isQuickMode ? undefined : emptySuggestion;

  const displayedResults = useMemo(() => applyEquipmentFilter(effectiveResults), [effectiveResults, applyEquipmentFilter]);

  // US-017: seasonal suggestions by location — see utils/season.ts for the
  // latitude-sign-only simplification this deliberately makes.
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [seasonResults, setSeasonResults] = useState<RecipeDetail[] | null>(null);
  const [seasonLabel, setSeasonLabel] = useState<Season | null>(null);

  async function handleSeasonalPress() {
    setSeasonLoading(true);
    setSeasonError(null);
    setSeasonResults(null);
    try {
      // AC3: location is only ever requested here, on this explicit tap —
      // never automatically on screen mount.
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setSeasonError('Permissão de localização negada — não é possível sugerir receitas da estação sem ela.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({});
      const season = seasonForLocation(position.coords.latitude);
      setSeasonLabel(season);
      if (season === null) {
        // Tropical latitude (see utils/season.ts) — no dominant season to
        // filter by. Searching with no filter would just dump the entire
        // catalog here, looking like the list above it duplicated; show the
        // explanatory message instead and nothing else.
        setSeasonResults([]);
        return;
      }
      const result = await searchRecipes({ season });
      setSeasonResults(result.results);
    } catch (err) {
      setSeasonError(err instanceof Error ? err.message : 'Não foi possível obter sua localização agora.');
    } finally {
      setSeasonLoading(false);
    }
  }

  // US-016: real on-device speech-to-text (expo-speech-recognition, OS-level,
  // no API key) transcribes into `voiceText`; utils/voiceIntent.ts's
  // keyword-based intent parser (real, not mocked) then extracts filters from
  // that text exactly as it did from typed text before. Typing stays as a
  // fallback input (e.g. this native module doesn't run in Expo Go, only in
  // a real build) — the parser doesn't care which one filled the field.
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceSummary, setVoiceSummary] = useState<string | null>(null);
  const [micListening, setMicListening] = useState(false);

  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript;
    if (transcript) setVoiceText(transcript);
  });
  useSpeechRecognitionEvent('end', () => setMicListening(false));
  useSpeechRecognitionEvent('error', (event) => {
    setMicListening(false);
    if (event.error === 'no-speech') return; // user just didn't say anything — no need to alarm them
    setVoiceFeedback(event.message || 'Não foi possível reconhecer a fala. Tente novamente.');
  });

  async function toggleMic() {
    if (micListening) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permissão necessária', 'Precisamos de acesso ao microfone para a busca por voz.');
        return;
      }
      setVoiceFeedback(null);
      setMicListening(true);
      ExpoSpeechRecognitionModule.start({ lang: 'pt-BR', interimResults: true });
    } catch {
      setMicListening(false);
      Alert.alert(
        'Recurso indisponível neste modo',
        'A busca por voz com microfone só funciona num app instalado (build) — não funciona no Expo Go. ' +
          'Você pode continuar digitando abaixo.'
      );
    }
  }

  function openVoiceModal() {
    setVoiceText('');
    setVoiceFeedback(null);
    setVoiceModalVisible(true);
  }

  function closeVoiceModal() {
    if (micListening) {
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // Not linked (Expo Go) — nothing was actually listening, safe to ignore.
      }
    }
    setVoiceModalVisible(false);
  }

  function submitVoiceSearch() {
    // AC3: only a literally empty submission counts as "didn't understand" —
    // any non-empty text always resolves to at least a plain-text search.
    if (!voiceText.trim()) {
      setVoiceFeedback('Não entendi muito bem — tente de novo com outras palavras.');
      return;
    }
    const { params, matchedKeywords } = parseVoiceIntent(voiceText);
    closeVoiceModal();
    setQuickFilter('Todas');
    setShowFilters(matchedKeywords.length > 0);
    setQuery(params.q ?? '');
    setExcludeIngredient(params.excludeIngredient ?? '');
    setHighlightIngredient('');
    setDifficulty(null);
    setDiets(params.diet ? [params.diet] : []);
    setPrepTime(params.maxDurationMin !== undefined ? 'Até 15 minutos' : null);
    setVoiceSummary(
      matchedKeywords.length > 0 ? `Entendi: ${matchedKeywords.join(', ')}.` : `Busquei por "${voiceText.trim()}".`
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <Text style={typography.screenTitle}>Receitas</Text>
          <View style={styles.titleActions}>
            {/* US-053 — "Minhas coleções": organize recipes into thematic folders. */}
            <Pressable
              onPress={() => navigation.navigate('Collections')}
              style={styles.newRecipeButton}
              hitSlop={8}
            >
              <Feather name="folder" size={18} color={colors.ink} />
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('NewRecipeChoose')}
              style={styles.newRecipeButton}
              hitSlop={8}
            >
              <Feather name="plus" size={20} color={colors.ink} />
            </Pressable>
          </View>
        </View>

        <View style={styles.searchBar}>
          <Feather name="search" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="confit de pato"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
          />
          <Pressable onPress={openVoiceModal} hitSlop={8} style={styles.icon}>
            <Feather name="mic" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
        <Text style={styles.hint}>Toque no microfone para buscar por voz</Text>
        {!!voiceSummary && <Text style={styles.hint}>{voiceSummary}</Text>}

        <View style={styles.chipsRow}>
          {QUICK_FILTERS.map((filter) => (
            <Chip
              key={filter}
              label={filter}
              selected={quickFilter === filter}
              onPress={() => setQuickFilter(filter)}
            />
          ))}
          <Pressable style={styles.addFilter} onPress={() => setShowFilters((v) => !v)}>
            <Text style={styles.addFilterText}>+ Adicionar filtro</Text>
          </Pressable>
        </View>

        <Chip
          label="Só com meu equipamento"
          selected={equipmentOnly}
          onPress={() => setEquipmentOnly((v) => !v)}
          style={styles.equipmentChip}
        />

        {techniques.length > 0 && (
          <View style={styles.techniquesSection}>
            <Text style={styles.sectionLabel}>TÉCNICAS CULINÁRIAS</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.techniquesScroll}>
              {techniques.map((t) => (
                <Chip
                  key={t.id}
                  label={t.name}
                  onPress={() => navigation.navigate('TechniqueDetail', { techniqueId: t.id })}
                />
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.seasonSection}>
          <Pressable style={styles.seasonButton} onPress={handleSeasonalPress} disabled={seasonLoading}>
            <Feather name="sun" size={16} color={colors.ink} />
            <Text style={styles.seasonButtonText}>
              {seasonLoading ? 'Buscando sua localização…' : 'Receitas da estação'}
            </Text>
          </Pressable>
          {!!seasonError && <Text style={styles.hint}>{seasonError}</Text>}
          {!seasonError && seasonResults && seasonLabel === null && (
            <Text style={styles.hint}>
              Sua região fica perto do equador e não tem estações bem definidas — mostrando receitas de todas as estações.
            </Text>
          )}
          {!seasonError && !!seasonLabel && seasonResults && (
            <Text style={styles.hint}>
              Estação detectada: {seasonLabel}
              {seasonResults.length === 0 ? ' — nenhuma receita encontrada.' : '.'}
            </Text>
          )}
          {seasonResults && seasonResults.length > 0 && (
            <View style={styles.seasonResults}>
              {seasonResults.map((recipe) => (
                <RecipeListItem
                  key={recipe.id}
                  recipe={toDisplayRecipe(recipe)}
                  subtitle={`${recipe.ingredients.length} ingredientes`}
                  onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
                />
              ))}
            </View>
          )}
        </View>

        {showFilters && (
          <View style={styles.filterPanel}>
            <Text style={styles.filterGroupLabel}>Tempo de preparo</Text>
            {PREP_TIMES.map((option) => (
              <SelectableRow
                key={option}
                label={option}
                selected={prepTime === option}
                onPress={() => setPrepTime((prev) => (prev === option ? null : option))}
              />
            ))}

            <Text style={[styles.filterGroupLabel, styles.filterGroupSpacing]}>Dificuldade</Text>
            {DIFFICULTIES.map((option) => (
              <SelectableRow
                key={option}
                shape="radio"
                label={option}
                selected={difficulty === option}
                onPress={() => setDifficulty((prev) => (prev === option ? null : option))}
              />
            ))}

            <Text style={[styles.filterGroupLabel, styles.filterGroupSpacing]}>Tipo de dieta</Text>
            {DIETS.map((option) => (
              <SelectableRow
                key={option}
                label={option}
                selected={diets.includes(option)}
                onPress={() => toggleDiet(option)}
              />
            ))}
            {diets.length > 1 && (
              <Text style={styles.hint}>
                A busca só suporta uma dieta por vez — apenas "{diets[0]}" será considerada.
              </Text>
            )}

            <Text style={[styles.filterGroupLabel, styles.filterGroupSpacing]}>Ingrediente em destaque</Text>
            <TextInput
              value={highlightIngredient}
              onChangeText={setHighlightIngredient}
              placeholder="ex.: cogumelos"
              placeholderTextColor={colors.textTertiary}
              style={styles.filterInput}
            />

            <Text style={[styles.filterGroupLabel, styles.filterGroupSpacing]}>Ingrediente a excluir</Text>
            <TextInput
              value={excludeIngredient}
              onChangeText={setExcludeIngredient}
              placeholder="ex.: glúten"
              placeholderTextColor={colors.textTertiary}
              style={styles.filterInput}
            />
          </View>
        )}

        <View style={styles.results}>
          {effectiveLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

          {!effectiveLoading && effectiveError && (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{effectiveError}</Text>
            </View>
          )}

          {!effectiveLoading && !effectiveError && displayedResults.length === 0 && (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>
                {equipmentOnly && effectiveResults.length > 0
                  ? 'Nenhuma receita usa só o equipamento que você tem.'
                  : effectiveEmptyMessage}
              </Text>
              {!!effectiveEmptySuggestion && (
                <Text style={styles.infoText}>Tente remover o filtro: {effectiveEmptySuggestion}</Text>
              )}
            </View>
          )}

          {!effectiveLoading &&
            !effectiveError &&
            displayedResults.map((recipe) => (
              <RecipeListItem
                key={recipe.id}
                recipe={toDisplayRecipe(recipe)}
                subtitle={`${recipe.ingredients.length} ingredientes`}
                onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
              />
            ))}
        </View>
      </ScrollView>

      <Modal
        visible={voiceModalVisible}
        animationType="slide"
        transparent
        onRequestClose={closeVoiceModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={typography.cardTitleSmall}>Busca por voz</Text>
              <Pressable onPress={closeVoiceModal} hitSlop={10}>
                <Feather name="x" size={22} color={colors.ink} />
              </Pressable>
            </View>

            <Text style={styles.modalSubtitle}>
              Diga o que você quer cozinhar, ou digite abaixo. O reconhecimento de fala é real
              (processado pelo próprio sistema do aparelho), mas o entendimento do que você disse
              usa um analisador de palavras-chave simples, não um modelo de linguagem completo —
              frases fora do padrão viram uma busca por texto comum.
            </Text>

            <Pressable
              onPress={toggleMic}
              style={[styles.micButton, micListening && styles.micButtonActive]}
            >
              <Feather name={micListening ? 'square' : 'mic'} size={20} color={micListening ? colors.white : colors.ink} />
              <Text style={[styles.micButtonText, micListening && styles.micButtonTextActive]}>
                {micListening ? 'Ouvindo… toque para parar' : 'Toque para falar'}
              </Text>
            </Pressable>

            <FormField
              label="O que você quer cozinhar?"
              value={voiceText}
              onChangeText={setVoiceText}
              placeholder='ex.: "algo rápido com frango, sem glúten"'
            />

            {!!voiceFeedback && <Text style={styles.submitError}>{voiceFeedback}</Text>}

            <Button label="Buscar" onPress={submitVoiceSearch} style={styles.submitButton} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.l,
    paddingBottom: spacing.xxxl,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.s,
    marginBottom: spacing.l,
  },
  titleActions: { flexDirection: 'row', gap: spacing.s },
  newRecipeButton: {
    width: 40,
    height: 40,
    borderRadius: radii.s,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    height: 52,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
    marginLeft: spacing.m,
  },
  icon: {
    marginRight: spacing.m,
  },
  hint: {
    fontSize: 12,
    color: colors.textTertiary,
    marginTop: spacing.s,
    lineHeight: 17,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing.l,
    gap: spacing.s,
  },
  addFilter: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: 10,
  },
  addFilterText: {
    fontSize: 14,
    color: colors.ink,
    fontWeight: '500',
  },
  equipmentChip: {
    marginTop: spacing.s,
    alignSelf: 'flex-start',
  },
  techniquesSection: {
    marginTop: spacing.l,
  },
  sectionLabel: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  techniquesScroll: {
    flexDirection: 'row',
  },
  seasonSection: {
    marginTop: spacing.l,
  },
  seasonButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: 10,
  },
  seasonButtonText: {
    fontSize: 14,
    color: colors.ink,
    fontWeight: '500',
  },
  seasonResults: {
    marginTop: spacing.m,
  },
  filterPanel: {
    marginTop: spacing.xl,
    paddingTop: spacing.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  filterGroupLabel: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.xs,
  },
  filterGroupSpacing: {
    marginTop: spacing.l,
  },
  filterInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    height: 48,
    fontSize: 14,
    color: colors.ink,
  },
  results: {
    marginTop: spacing.xl,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.l,
    borderTopRightRadius: radii.l,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.l,
    paddingBottom: spacing.xxxl,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.l,
  },
  modalSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
    marginBottom: spacing.l,
  },
  micButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingVertical: spacing.m,
    marginBottom: spacing.l,
  },
  micButtonActive: { backgroundColor: colors.black, borderColor: colors.black },
  micButtonText: { fontSize: 14, fontWeight: '500', color: colors.ink },
  micButtonTextActive: { color: colors.white },
  submitError: {
    fontSize: 12,
    color: colors.danger,
    marginTop: spacing.s,
    marginBottom: spacing.s,
    textAlign: 'center',
  },
  submitButton: {
    marginTop: spacing.m,
  },
});
