import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { Placeholder, Button, IconCircleButton, ProgressBar, Chip, Badge } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import {
  adaptEquipment,
  applySubstitution,
  createRecipeNote,
  deleteRecipe,
  deleteRecipeNote,
  getAccompaniments,
  getCollaborativeTags,
  getCostEstimate,
  getNutrition,
  getRecipe,
  getRecipeNotes,
  listRecipeVariants,
  scaleRecipe,
  setFavorite as setFavoriteApi,
  trackUse,
  updateRecipeNote,
  voteCollaborativeTag,
  AccompanimentRecipe,
  AdaptEquipmentResult,
  EQUIPMENT_LABELS,
  NutritionTotals,
  RecipeCostEstimate,
  RecipeDetail,
  RecipeNote,
  RecipeVariant,
  ScaledStepTiming,
  VisibleCollaborativeTag,
} from '../api/recipes';
import { addRecipeToCollection, listCollections, Collection } from '../api/collections';
import { likeRecipe, unlikeRecipe } from '../api/social';
import { lookupSubstitutions, SubstitutionOption } from '../api/substitutions';
import { getPantryItems, PantryItem } from '../api/pantry';
import { getProfile, DailyGoals } from '../api/profile';
import { setPlanMeal, MealSlot, Weekday } from '../api/plan';
import { addShoppingListItemsBulk, setIngredientCustomPrice } from '../api/shoppingList';
import { useSession } from '../state/SessionContext';
import { ALLERGENS, canonicalAllergenKey } from '../utils/allergens';
import { buildRecipeQrPayload, QR_SIZE_WARNING_THRESHOLD, serializeRecipeQrPayload } from '../utils/recipeQr';

const ACCOMPANIMENT_WEEKDAYS: Weekday[] = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
const ACCOMPANIMENT_MEALS: { key: MealSlot; label: string }[] = [
  { key: 'almoco', label: 'Almoço' },
  { key: 'jantar', label: 'Jantar' },
  { key: 'lanche', label: 'Lanche' },
];

type Tab = 'Ingredientes' | 'Modo de Preparo' | 'Nutrição';
const TABS: Tab[] = ['Ingredientes', 'Modo de Preparo', 'Nutrição'];

/** Common shape rendered by the ingredients tab, satisfied by both the recipe's own
 * `RecipeDetailIngredient[]` and the `RecipeIngredient[]` returned by scale/apply-substitution. */
interface DisplayIngredient {
  id?: string;
  name: string;
  quantity: number;
  unit: string;
}

const NUTRIENTS: Array<{ key: keyof NutritionTotals; label: string; unit: string }> = [
  { key: 'calories', label: 'Calorias', unit: 'kcal' },
  { key: 'protein', label: 'Proteínas', unit: 'g' },
  { key: 'carbs', label: 'Carboidratos', unit: 'g' },
  { key: 'fat', label: 'Gorduras', unit: 'g' },
  { key: 'fiber', label: 'Fibras', unit: 'g' },
  { key: 'sodium', label: 'Sódio', unit: 'mg' },
  { key: 'sugar', label: 'Açúcar', unit: 'g' },
];

/** Lowercases and strips accents so pantry/ingredient names compare loosely
 * (e.g. "cogumelos" ~ "Cogumelos frescos"). Good-enough UX parity with the
 * old mock's per-ingredient `have` flag — not a certified computation. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

function formatQuantity(quantity: number): string {
  return Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(1).replace(/\.0$/, '');
}

/** US-036 — a scaled-down step timer can land under a minute (30s floor), so
 * seconds are shown below that threshold instead of rounding to "0 min". */
function formatTimerSec(sec: number): string {
  return sec < 60 ? `${sec} s` : `${Math.round(sec / 60)} min`;
}

export function RecipeDetailScreen({ navigation, route }: RootScreenProps<'RecipeDetail'>) {
  const recipeId = route.params.recipeId;
  const { user } = useSession();

  // Bumped when the screen regains focus (e.g. back from editing) so the
  // recipe and its nutrition are re-fetched.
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

  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>('Ingredientes');
  const [servings, setServings] = useState(1);
  const [favorite, setFavoriteState] = useState(false);
  // US-063 — same like mechanism the feed already uses (social.ts's likeRecipe/unlikeRecipe), separate concept from the bookmark-style "favorite" heart above.
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [scaleWarning, setScaleWarning] = useState<string | undefined>(undefined);
  // US-034 — plain-language explanation when the measure-feedback adjustment kicked in.
  const [adjustmentNote, setAdjustmentNote] = useState<string | undefined>(undefined);
  const [ingredients, setIngredients] = useState<DisplayIngredient[]>([]);
  // US-036 — per-step adjusted timers + recalculated total time, only populated when scaling down.
  const [scaledSteps, setScaledSteps] = useState<ScaledStepTiming[]>([]);
  const [estimatedTotalTimeMin, setEstimatedTotalTimeMin] = useState<number | undefined>(undefined);

  // US-037 — "Adaptar para outro equipamento" sheet.
  const [equipmentSheetOpen, setEquipmentSheetOpen] = useState(false);
  const [targetEquipment, setTargetEquipment] = useState<string | null>(null);
  const [adaptLoading, setAdaptLoading] = useState(false);
  const [adaptResult, setAdaptResult] = useState<AdaptEquipmentResult | null>(null);

  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);

  const [activeIngredient, setActiveIngredient] = useState<DisplayIngredient | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [subMessage, setSubMessage] = useState<string | null>(null);
  const [substitutions, setSubstitutions] = useState<SubstitutionOption[]>([]);

  // US-027 — accompaniment suggestions (only meaningful for a 'principal' recipe).
  const [accompaniments, setAccompaniments] = useState<AccompanimentRecipe[]>([]);
  const [accompanimentsLoading, setAccompanimentsLoading] = useState(false);
  const [addingAccompaniment, setAddingAccompaniment] = useState<AccompanimentRecipe | null>(null);
  const [pickerWeekday, setPickerWeekday] = useState<Weekday>('SEG');
  const [pickerMeal, setPickerMeal] = useState<MealSlot>('almoco');
  const [addingToPlan, setAddingToPlan] = useState(false);

  const [nutritionLoading, setNutritionLoading] = useState(true);
  const [nutritionError, setNutritionError] = useState<string | null>(null);
  const [perServing, setPerServing] = useState<NutritionTotals | null>(null);
  const [missingData, setMissingData] = useState<Array<{ ingredientId: string; name: string; reason: string }>>([]);
  const [dailyGoals, setDailyGoals] = useState<DailyGoals | null>(null);

  // US-060 — dynamic/overridable cost-per-serving estimate.
  const [costEstimate, setCostEstimate] = useState<RecipeCostEstimate | null>(null);
  const [costEstimateLoading, setCostEstimateLoading] = useState(true);
  const [costEstimateError, setCostEstimateError] = useState<string | null>(null);
  const [customPriceDrafts, setCustomPriceDrafts] = useState<Record<string, string>>({});
  const [savingCustomPrice, setSavingCustomPrice] = useState<string | null>(null);

  // US-058 — "Adicionar ingredientes faltantes à lista de compras".
  const [addingMissingToList, setAddingMissingToList] = useState(false);

  // US-049 — "Minhas anotações": private, per-account notes on this recipe,
  // loaded alongside the recipe so they're already visible on reopen (AC).
  const [notes, setNotes] = useState<RecipeNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [newNoteText, setNewNoteText] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  // US-052 — "Tags da comunidade": only tags that already met the visibility
  // threshold come back from the API (see collaborative-tags.service.ts) —
  // there's no "hidden" state to render here, just what's visible.
  const [tags, setTags] = useState<VisibleCollaborativeTag[]>([]);
  const [newTagText, setNewTagText] = useState('');
  const [suggestingTag, setSuggestingTag] = useState(false);
  const [tagError, setTagError] = useState<string | null>(null);

  // US-055 — this account's saved variants of the recipe + which one (if
  // any) is currently selected ("Original" = null = the base recipe).
  const [variants, setVariants] = useState<RecipeVariant[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);

  // US-053 — "Adicionar a uma coleção" sheet.
  const [collectionSheetOpen, setCollectionSheetOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionsLoading, setCollectionsLoading] = useState(false);
  const [addingToCollectionId, setAddingToCollectionId] = useState<string | null>(null);

  // US-062 — "Compartilhar via QR code" sheet.
  const [qrSheetOpen, setQrSheetOpen] = useState(false);

  // Main recipe fetch.
  useEffect(() => {
    setLoading(true);
    setError(null);
    getRecipe(recipeId)
      .then((data) => {
        setRecipe(data);
        // US-056 (AC1/AC3) — default to the account's last-used servings for
        // this favorite when one exists; otherwise the recipe's own default.
        setServings(data.usageContext?.lastServings ?? data.servings);
        setIngredients(data.ingredients);
        setFavoriteState(data.myFavorite);
        setLiked(data.myLike);
        setLikeCount(data.likeCount);
      })
      .catch((err) => {
        setRecipe(null);
        setError(err instanceof Error ? err.message : 'Não foi possível carregar a receita.');
      })
      .finally(() => setLoading(false));
  }, [recipeId, reloadKey]);

  // US-049 — notes fetch, alongside the recipe so they're visible on reopen without extra taps.
  useEffect(() => {
    setNotesLoading(true);
    getRecipeNotes(recipeId)
      .then(setNotes)
      .catch(() => setNotes([]))
      .finally(() => setNotesLoading(false));
  }, [recipeId, reloadKey]);

  // US-052 — "Tags da comunidade", public (works even logged out, though
  // suggesting a new one still needs a session).
  useEffect(() => {
    getCollaborativeTags(recipeId)
      .then(setTags)
      .catch(() => setTags([]));
  }, [recipeId, reloadKey]);

  // US-055 — this account's saved variants of the recipe, if any.
  useEffect(() => {
    setSelectedVariantId(null);
    listRecipeVariants(recipeId)
      .then(setVariants)
      .catch(() => setVariants([]));
  }, [recipeId, reloadKey]);

  // US-027 — only a 'principal' recipe (the default when `course` is unset)
  // gets accompaniment suggestions; the backend already returns an empty
  // list for anything else, but skipping the call entirely avoids a useless
  // round-trip for every non-'principal' recipe detail view.
  useEffect(() => {
    if (!recipe || (recipe.course && recipe.course !== 'principal')) {
      setAccompaniments([]);
      return;
    }
    setAccompanimentsLoading(true);
    getAccompaniments(recipe.id)
      .then(setAccompaniments)
      .catch(() => setAccompaniments([]))
      .finally(() => setAccompanimentsLoading(false));
  }, [recipe]);

  // Pantry snapshot, fetched once, used only to compute a client-side have/missing dot.
  useEffect(() => {
    getPantryItems()
      .then((result) => setPantryItems(result.items))
      .catch(() => setPantryItems([]));
  }, []);

  // Nutrition + this account's daily goals, fetched once.
  useEffect(() => {
    setNutritionLoading(true);
    setNutritionError(null);
    Promise.all([getNutrition(recipeId), getProfile()])
      .then(([nutrition, profile]) => {
        setPerServing(nutrition.perServing);
        setMissingData(nutrition.missingData);
        setDailyGoals(profile.dailyGoals);
      })
      .catch((err) => {
        setNutritionError(err instanceof Error ? err.message : 'Não foi possível carregar a nutrição.');
      })
      .finally(() => setNutritionLoading(false));
  }, [recipeId, reloadKey]);

  // US-060 — cost-per-serving estimate, fetched alongside nutrition.
  const loadCostEstimate = useCallback(() => {
    setCostEstimateLoading(true);
    setCostEstimateError(null);
    getCostEstimate(recipeId)
      .then(setCostEstimate)
      .catch((err) => {
        setCostEstimateError(err instanceof Error ? err.message : 'Não foi possível estimar o custo.');
      })
      .finally(() => setCostEstimateLoading(false));
  }, [recipeId]);

  useEffect(() => {
    loadCostEstimate();
  }, [loadCostEstimate, reloadKey]);

  async function handleSaveCustomPrice(ingredientName: string) {
    const raw = customPriceDrafts[ingredientName] ?? '';
    const price = Number(raw.replace(',', '.'));
    if (!Number.isFinite(price) || price <= 0) {
      Alert.alert('Erro', 'Informe um preço válido (maior que zero).');
      return;
    }
    setSavingCustomPrice(ingredientName);
    try {
      await setIngredientCustomPrice(ingredientName, price);
      setCustomPriceDrafts((prev) => ({ ...prev, [ingredientName]: '' }));
      loadCostEstimate();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível salvar o preço.');
    } finally {
      setSavingCustomPrice(null);
    }
  }

  // US-058 — adds every currently-missing ingredient to the real shopping
  // list in one action. AC3 ("não sinalizar nenhum item faltante quando tudo
  // já estiver na despensa") is satisfied by construction: the button that
  // calls this is only rendered when `missingIngredients.length > 0`.
  async function handleAddMissingIngredientsToShoppingList() {
    if (missingIngredients.length === 0) return;
    setAddingMissingToList(true);
    try {
      await addShoppingListItemsBulk(
        missingIngredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit }))
      );
      Alert.alert('Pronto', 'Ingredientes faltantes adicionados à lista de compras.');
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível adicionar à lista de compras.');
    } finally {
      setAddingMissingToList(false);
    }
  }

  // Servings stepper → scale on the backend (authoritative recalculated quantities)
  // whenever it differs from the recipe's own servings; otherwise show the
  // original ingredients with no extra call.
  useEffect(() => {
    if (!recipe) return;
    if (servings === recipe.servings) {
      setScaleWarning(undefined);
      setAdjustmentNote(undefined);
      setIngredients(recipe.ingredients);
      setScaledSteps([]);
      setEstimatedTotalTimeMin(undefined);
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(() => {
      scaleRecipe(recipe.id, servings)
        .then((result) => {
          if (cancelled) return;
          setIngredients(result.ingredients);
          setScaleWarning(result.warning);
          setAdjustmentNote(result.adjustmentApplied ? result.adjustmentNote : undefined);
          setScaledSteps(result.scaledSteps ?? []);
          setEstimatedTotalTimeMin(result.estimatedTotalTimeMin);
        })
        .catch(() => {
          // Scaling is a nice-to-have on top of the already-loaded recipe —
          // leave the previously-shown ingredients in place on failure.
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [servings, recipe]);

  const pantryHaveSet = useMemo(() => pantryItems.map((item) => normalize(item.name)), [pantryItems]);

  function hasIngredientInPantry(name: string): boolean {
    const n = normalize(name);
    return pantryHaveSet.some((pantryName) => pantryName === n || pantryName.includes(n) || n.includes(pantryName));
  }

  // US-058 — every currently-displayed ingredient not found in the pantry.
  const missingIngredients = useMemo(
    () => ingredients.filter((i) => !hasIngredientInPantry(i.name)),
    [ingredients, pantryHaveSet]
  );

  // US-062 — compact QR payload for the CURRENT recipe (original servings,
  // not the on-screen scaled ones — the import flow re-scales on its own).
  const qrPayloadString = useMemo(() => (recipe ? serializeRecipeQrPayload(buildRecipeQrPayload(recipe)) : ''), [
    recipe,
  ]);
  const qrPayloadTooLarge = qrPayloadString.length > QR_SIZE_WARNING_THRESHOLD;

  function openSubstitutionSheet(ingredient: DisplayIngredient) {
    setActiveIngredient(ingredient);
    setSubLoading(true);
    setSubMessage(null);
    setSubstitutions([]);
    lookupSubstitutions(ingredient.name)
      .then((result) => {
        setSubstitutions(result.substitutions);
        if (!result.found) setSubMessage(result.message ?? null);
      })
      .catch((err) => {
        setSubMessage(err instanceof Error ? err.message : 'Não foi possível buscar substituições.');
      })
      .finally(() => setSubLoading(false));
  }

  function closeSubstitutionSheet() {
    setActiveIngredient(null);
  }

  // US-056 — applies a previously-used substitution hint when tapped (never
  // automatically, see the ingredients-tab render above).
  function handleApplyLastSubstitution(ingredient: DisplayIngredient, substitutionName: string) {
    if (!recipe || !ingredient.id) return;
    applySubstitution(recipe.id, ingredient.id, substitutionName)
      .then((result) => setIngredients(result.ingredients))
      .catch((err) => {
        Alert.alert('Erro ao aplicar substituição', err instanceof Error ? err.message : 'Tente novamente.');
      });
  }

  function handlePickSubstitution(sub: SubstitutionOption) {
    if (!recipe || !activeIngredient?.id) {
      closeSubstitutionSheet();
      return;
    }
    applySubstitution(recipe.id, activeIngredient.id, sub.name)
      .then((result) => {
        setIngredients(result.ingredients);
      })
      .catch(() => {
        // Best-effort — leave the ingredient list as-is if the swap fails.
      })
      .finally(() => closeSubstitutionSheet());
  }

  function openEquipmentSheet() {
    setEquipmentSheetOpen(true);
    setTargetEquipment(null);
    setAdaptResult(null);
  }

  function closeEquipmentSheet() {
    setEquipmentSheetOpen(false);
  }

  function handlePickTargetEquipment(label: string) {
    if (!recipe) return;
    setTargetEquipment(label);
    setAdaptLoading(true);
    setAdaptResult(null);
    adaptEquipment(recipe.id, label)
      .then(setAdaptResult)
      .catch((err) => {
        setAdaptResult({
          ok: false,
          message: err instanceof Error ? err.message : 'Não foi possível adaptar para este equipamento.',
        });
      })
      .finally(() => setAdaptLoading(false));
  }

  function handleStartGuidedCooking() {
    if (!recipe) return;
    trackUse(recipe.id).catch(() => {
      // Fire-and-forget nice-to-have side effect — not critical path.
    });
    // US-055 — the selected variant's stepOverrides apply on top of the base
    // steps for this guided-cooking session (see cooking.service.ts#getSession).
    navigation.navigate('GuidedCooking', { recipeId: recipe.id, variantId: selectedVariantId ?? undefined });
  }

  const isOwner = !!recipe && !!user && recipe.createdByUserId === user.id;
  // Altura do texto do aviso de intolerância — o ícone acompanha o número de linhas.
  const [unsafeTextHeight, setUnsafeTextHeight] = useState(0);

  function handleToggleFavorite() {
    if (!recipe) return;
    const next = !favorite;
    setFavoriteState(next); // optimistic — reverted on failure below
    setFavoriteApi(recipe.id, next).catch((err) => {
      setFavoriteState(!next);
      Alert.alert('Erro ao favoritar', err instanceof Error ? err.message : 'Tente novamente.');
    });
  }

  function handleToggleLike() {
    if (!recipe) return;
    const next = !liked;
    setLiked(next); // optimistic — reverted on failure below
    setLikeCount((c) => c + (next ? 1 : -1));
    (next ? likeRecipe(recipe.id) : unlikeRecipe(recipe.id)).catch((err) => {
      setLiked(!next);
      setLikeCount((c) => c + (next ? -1 : 1));
      Alert.alert('Erro ao curtir', err instanceof Error ? err.message : 'Tente novamente.');
    });
  }

  function handleRate() {
    // US-055 — rating while a variant is selected rates THAT variant,
    // separately from the base recipe's own rating history.
    navigation.navigate('RateRecipe', { recipeId, variantId: selectedVariantId ?? undefined });
  }

  // US-049 — add/edit/delete private notes. Optimistic-ish: the input/editor
  // only clears once the call succeeds, so a failure leaves the user's text
  // in place to retry.
  function handleAddNote() {
    const text = newNoteText.trim();
    if (!text) return;
    setAddingNote(true);
    createRecipeNote(recipeId, text)
      .then((note) => {
        setNotes((prev) => [...prev, note]);
        setNewNoteText('');
      })
      .catch((err) => {
        Alert.alert('Erro ao salvar anotação', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setAddingNote(false));
  }

  function handleStartEditNote(note: RecipeNote) {
    setEditingNoteId(note.id);
    setEditingNoteText(note.text);
  }

  function handleCancelEditNote() {
    setEditingNoteId(null);
    setEditingNoteText('');
  }

  function handleSaveEditNote(noteId: string) {
    const text = editingNoteText.trim();
    if (!text) return;
    setSavingNoteId(noteId);
    updateRecipeNote(recipeId, noteId, text)
      .then((updated) => {
        setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
        setEditingNoteId(null);
        setEditingNoteText('');
      })
      .catch((err) => {
        Alert.alert('Erro ao salvar anotação', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setSavingNoteId(null));
  }

  function handleDeleteNote(noteId: string) {
    Alert.alert('Excluir anotação', 'Tem certeza que deseja excluir esta anotação?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          deleteRecipeNote(recipeId, noteId)
            .then(() => setNotes((prev) => prev.filter((n) => n.id !== noteId)))
            .catch((err) => {
              Alert.alert('Erro ao excluir anotação', err instanceof Error ? err.message : 'Tente novamente.');
            });
        },
      },
    ]);
  }

  // US-052 — "+ sugerir tag"; one vote per account per normalized tag text
  // (idempotent server-side). The input only clears on success.
  function handleSuggestTag() {
    const tag = newTagText.trim();
    if (!tag) return;
    setSuggestingTag(true);
    setTagError(null);
    voteCollaborativeTag(recipeId, tag)
      .then(() => {
        setNewTagText('');
        // The new vote may not have crossed the visibility threshold yet —
        // re-fetch so a tag that DID just become visible shows up right away.
        return getCollaborativeTags(recipeId).then(setTags);
      })
      .catch((err) => {
        setTagError(err instanceof Error ? err.message : 'Não foi possível sugerir esta tag.');
      })
      .finally(() => setSuggestingTag(false));
  }

  // US-055 — tapping a variant chip swaps which version's steps/rating are
  // in effect; `null` means "Original" (the base recipe).
  function handleSelectVariant(variantId: string | null) {
    setSelectedVariantId(variantId);
  }

  const selectedVariant = variants.find((v) => v.id === selectedVariantId) ?? null;

  // US-053 — "Adicionar a uma coleção".
  function openCollectionSheet() {
    setCollectionSheetOpen(true);
    setCollectionsLoading(true);
    listCollections()
      .then(setCollections)
      .catch(() => setCollections([]))
      .finally(() => setCollectionsLoading(false));
  }

  function handleAddToCollection(collectionId: string) {
    setAddingToCollectionId(collectionId);
    addRecipeToCollection(collectionId, recipeId)
      .then(() => {
        setCollectionSheetOpen(false);
      })
      .catch((err) => {
        Alert.alert('Erro ao adicionar', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setAddingToCollectionId(null));
  }

  function openAccompanimentPicker(accompaniment: AccompanimentRecipe) {
    setAddingAccompaniment(accompaniment);
    setPickerWeekday('SEG');
    setPickerMeal('almoco');
  }

  function handleAddAccompanimentToPlan() {
    if (!addingAccompaniment) return;
    setAddingToPlan(true);
    setPlanMeal(pickerWeekday, pickerMeal, addingAccompaniment.id)
      .then(() => {
        setAddingAccompaniment(null);
        Alert.alert('Adicionado ao planejamento', `"${addingAccompaniment.title}" foi adicionado ao seu planejamento.`);
      })
      .catch((err) => {
        Alert.alert('Erro ao planejar', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setAddingToPlan(false));
  }

  function handleEdit() {
    navigation.navigate('NewRecipeForm', { recipeId });
  }

  function handleDelete() {
    if (!recipe) return;
    Alert.alert('Excluir receita', `Tem certeza que deseja excluir "${recipe.title}"? Essa ação não pode ser desfeita.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          deleteRecipe(recipe.id)
            .then(() => navigation.goBack())
            .catch((err) => {
              Alert.alert('Erro ao excluir', err instanceof Error ? err.message : 'Tente novamente.');
            });
        },
      },
    ]);
  }

  if (loading) {
    return (
      <View style={styles.root}>
        <SafeAreaView edges={['top']} style={styles.loadingWrap}>
          <ActivityIndicator color={colors.ink} />
        </SafeAreaView>
      </View>
    );
  }

  if (error || !recipe) {
    return (
      <View style={styles.root}>
        <SafeAreaView edges={['top']} style={styles.errorHeader}>
          <IconCircleButton onPress={() => navigation.goBack()}>
            <Feather name="chevron-left" size={20} color={colors.ink} />
          </IconCircleButton>
        </SafeAreaView>
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>{error ?? 'Receita não encontrada.'}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        <View style={styles.imageWrap}>
          <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} style={styles.image} />
          <SafeAreaView edges={['top']} style={styles.imageOverlay}>
            <IconCircleButton onPress={() => navigation.goBack()}>
              <Feather name="chevron-left" size={20} color={colors.ink} />
            </IconCircleButton>
            <View style={styles.overlayActions}>
              {isOwner && (
                <>
                  <IconCircleButton onPress={handleEdit}>
                    <Feather name="edit-2" size={17} color={colors.ink} />
                  </IconCircleButton>
                  <IconCircleButton onPress={handleDelete}>
                    <Feather name="trash-2" size={17} color={colors.danger} />
                  </IconCircleButton>
                </>
              )}
              {/* US-053 — "Adicionar a uma coleção". */}
              <IconCircleButton onPress={openCollectionSheet}>
                <Feather name="folder-plus" size={17} color={colors.ink} />
              </IconCircleButton>
              {/* US-062 — "Compartilhar via QR code". */}
              <IconCircleButton onPress={() => setQrSheetOpen(true)}>
                <Ionicons name="qr-code-outline" size={18} color={colors.ink} />
              </IconCircleButton>
              <IconCircleButton onPress={handleToggleFavorite}>
                <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={18} color={colors.ink} />
              </IconCircleButton>
            </View>
          </SafeAreaView>
        </View>

        <View style={styles.body}>
          <Text style={typography.eyebrow}>{recipe.cuisine.toUpperCase()}</Text>
          <Text style={[typography.cardTitle, styles.title]}>{recipe.title}</Text>

          <View style={styles.metaRow}>
            <Text style={styles.meta}>{recipe.durationMin} min</Text>
            <Text style={styles.meta}>{recipe.difficulty}</Text>
            {/* US-050 — computed skill level, distinct from the creator-set `difficulty` above. */}
            <Badge label={recipe.skillLevel} tone="muted" />
            <View style={styles.stepper}>
              <Pressable
                onPress={() => setServings((s) => Math.max(1, s - 1))}
                style={styles.stepperButton}
              >
                <Text style={styles.stepperText}>–</Text>
              </Pressable>
              <Text style={styles.stepperValue}>{servings}</Text>
              <Pressable onPress={() => setServings((s) => s + 1)} style={styles.stepperButton}>
                <Text style={styles.stepperText}>+</Text>
              </Pressable>
            </View>
          </View>

          <Pressable onPress={handleToggleLike} style={styles.likeRow} hitSlop={8}>
            <Ionicons name={liked ? 'heart' : 'heart-outline'} size={16} color={colors.danger} />
            <Text style={styles.likeCountText}>
              {likeCount} {likeCount === 1 ? 'curtida' : 'curtidas'}
            </Text>
          </Pressable>

          <View style={styles.quickActionsRow}>
            {servings !== 1 && (
              <Pressable onPress={() => setServings(1)} style={styles.quickScaleButton} accessibilityRole="button">
                <Feather name="minimize-2" size={12} color={colors.ink} />
                <Text style={styles.quickScaleText}>Ajustar para 1 porção</Text>
              </Pressable>
            )}
            <Pressable onPress={openEquipmentSheet} style={styles.quickScaleButton} accessibilityRole="button">
              <Feather name="refresh-cw" size={12} color={colors.ink} />
              <Text style={styles.quickScaleText}>Adaptar para outro equipamento</Text>
            </Pressable>
          </View>

          {/* US-055 — only shown when this account has saved variants of this recipe. Tapping one swaps the selected version everywhere below (rating, guided cooking). */}
          {variants.length > 0 && (
            <View style={styles.variantsSection}>
              <Text style={styles.sectionLabel}>VERSÕES SALVAS</Text>
              <View style={styles.pickerChipsRow}>
                <Chip label="Original" selected={!selectedVariantId} onPress={() => handleSelectVariant(null)} />
                {variants.map((v) => (
                  <Chip
                    key={v.id}
                    label={v.label}
                    selected={selectedVariantId === v.id}
                    onPress={() => handleSelectVariant(v.id)}
                  />
                ))}
              </View>
            </View>
          )}

          {!!scaleWarning && <Text style={styles.scaleWarning}>{scaleWarning}</Text>}
          {!!adjustmentNote && <Text style={styles.adjustmentNote}>{adjustmentNote}</Text>}
          {estimatedTotalTimeMin != null && (
            <Text style={styles.adjustmentNote}>
              Tempo total recalculado para {servings} {servings === 1 ? 'porção' : 'porções'}: ~{estimatedTotalTimeMin} min
              (tempos de processos como ferver/cozinhar/assar não são reduzidos).
            </Text>
          )}

          {/* US-055 — when a variant is selected, its OWN rating summary/stars show here instead of the base recipe's. */}
          <Pressable style={styles.ratingCard} onPress={handleRate} accessibilityRole="button">
            <View style={styles.ratingSummary}>
              <Ionicons name="star" size={16} color={colors.ink} />
              <Text style={styles.ratingAverage}>
                {(selectedVariant ? selectedVariant.ratingSummary : recipe.ratingSummary)?.average != null
                  ? (selectedVariant ? selectedVariant.ratingSummary : recipe.ratingSummary).average!
                      .toFixed(1)
                      .replace('.', ',')
                  : '–'}
              </Text>
              <Text style={styles.ratingCount}>
                {(selectedVariant ? selectedVariant.ratingSummary : recipe.ratingSummary)?.count
                  ? `${(selectedVariant ? selectedVariant.ratingSummary : recipe.ratingSummary).count} ${
                      (selectedVariant ? selectedVariant.ratingSummary : recipe.ratingSummary).count === 1
                        ? 'avaliação'
                        : 'avaliações'
                    }${selectedVariant ? ` (versão "${selectedVariant.label}")` : ''}`
                  : selectedVariant
                  ? `Sem avaliações ainda para "${selectedVariant.label}"`
                  : 'Sem avaliações ainda'}
              </Text>
            </View>
            <View style={styles.ratingAction}>
              {(selectedVariant ? selectedVariant.myRating : recipe.myRating) ? (
                <>
                  <Text style={styles.ratingActionText}>
                    Sua nota: {(selectedVariant ? selectedVariant.myRating : recipe.myRating)!.stars}
                  </Text>
                  <Ionicons name="star" size={12} color={colors.white} />
                  <Feather name="edit-2" size={12} color={colors.white} style={styles.ratingActionIcon} />
                </>
              ) : (
                <Text style={styles.ratingActionText}>Avaliar</Text>
              )}
            </View>
          </Pressable>

          {recipe.safety === 'certified' && (
            <View style={styles.safeBadge}>
              <Feather name="check" size={13} color={colors.ink} />
              <Text style={styles.safeText}>Seguro para suas restrições</Text>
            </View>
          )}
          {recipe.safety === 'unsafe' && (
            <View style={styles.unsafeBox}>
              <Feather name="alert-triangle" size={Math.max(20, unsafeTextHeight)} color={colors.danger} />
              <View
                style={styles.unsafeTextWrap}
                onLayout={(e) => setUnsafeTextHeight(Math.round(e.nativeEvent.layout.height))}
              >
                <Text style={styles.unsafeTitle}>Esta receita contém ingredientes que você não pode comer</Text>
                {!!recipe.blockedAllergens?.length && (
                  <Text style={styles.unsafeDetail}>
                    Contém:{' '}
                    {recipe.blockedAllergens
                      .map((key) => {
                        const canonical = canonicalAllergenKey(key);
                        return ALLERGENS.find((a) => a.key === canonical)?.label ?? key;
                      })
                      .join(', ')}
                  </Text>
                )}
              </View>
            </View>
          )}
          {recipe.safety === 'unknown' && (
            <View style={styles.unknownBadge}>
              <Feather name="alert-circle" size={13} color={colors.textSecondary} />
              <Text style={styles.unknownText}>
                Não verificada — o autor não informou se ela contém algo que você não pode comer.
              </Text>
            </View>
          )}

          <View style={styles.tabsRow}>
            {TABS.map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} style={styles.tabButton}>
                <Text style={[styles.tabLabel, tab === t && styles.tabLabelActive]}>{t}</Text>
                {tab === t && <View style={styles.tabIndicator} />}
              </Pressable>
            ))}
          </View>

          {tab === 'Ingredientes' && (
            <View style={styles.tabContent}>
              {ingredients.map((ingredient, index) => {
                const have = hasIngredientInPantry(ingredient.name);
                // US-056 — this account's last-used substitution for this
                // ingredient (only populated for a favorite with a usage
                // context, see safety.service.ts). Shown as a hint, never
                // auto-applied — the user still has to tap it (AC: "não
                // aplicar a substituição silenciosamente").
                const lastSub = recipe.usageContext?.lastSubstitutions.find(
                  (s) => s.ingredientId === ingredient.id
                );
                return (
                  <View key={ingredient.id ?? `${ingredient.name}-${index}`}>
                    <Pressable
                      style={styles.ingredientRow}
                      onPress={() => !have && openSubstitutionSheet(ingredient)}
                    >
                      <View style={[styles.dot, have && styles.dotFilled]} />
                      <Text style={[styles.ingredientText, !have && styles.ingredientMissing]}>
                        {formatQuantity(ingredient.quantity)} {ingredient.unit} {ingredient.name}
                      </Text>
                    </Pressable>
                    {!!lastSub && (
                      <Pressable
                        style={styles.usageHintRow}
                        onPress={() => handleApplyLastSubstitution(ingredient, lastSub.substitutionName)}
                      >
                        <Feather name="refresh-cw" size={11} color={colors.textSecondary} />
                        <Text style={styles.usageHintText}>
                          Substituído da última vez por "{lastSub.substitutionName}" — toque para aplicar
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
              {ingredients.some((i) => !hasIngredientInPantry(i.name)) && (
                <Text style={styles.hint}>Toque em um item faltante para ver substituições.</Text>
              )}
              {/* US-058 — only rendered when there's at least one missing
                  ingredient (AC3 "não sinalizar faltante quando tudo já
                  estiver na despensa" holds by construction). */}
              {missingIngredients.length > 0 && (
                <Button
                  label="Adicionar ingredientes faltantes à lista"
                  variant="secondary"
                  loading={addingMissingToList}
                  onPress={handleAddMissingIngredientsToShoppingList}
                  style={styles.addMissingButton}
                />
              )}
            </View>
          )}

          {tab === 'Modo de Preparo' && (
            <View style={styles.tabContent}>
              {recipe.steps.map((step, index) => {
                // US-036 — when scaling down, the backend may return an
                // adjusted timer for this step (unchanged for a passive/
                // fixed process like fervura, scaled down for an active one).
                const adjusted = scaledSteps.find((s) => s.stepId === step.id)?.timerSec;
                const showsAdjusted = adjusted != null && adjusted !== step.timerSec;
                return (
                  <View key={step.id} style={styles.stepRow}>
                    <Text style={styles.stepNumber}>Passo {index + 1}</Text>
                    <Text style={styles.stepText}>{step.text}</Text>
                    {!!step.timerSec && (
                      <View style={styles.timerTag}>
                        <Feather name="clock" size={12} color={colors.textSecondary} />
                        <Text style={styles.timerText}>
                          Temporizador: {formatTimerSec(step.timerSec)}
                          {showsAdjusted ? ` (ajustado: ${formatTimerSec(adjusted as number)})` : ''}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {tab === 'Nutrição' && (
            <View style={styles.tabContent}>
              {nutritionLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

              {!nutritionLoading && nutritionError && (
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>{nutritionError}</Text>
                </View>
              )}

              {!nutritionLoading &&
                !nutritionError &&
                perServing &&
                dailyGoals &&
                NUTRIENTS.map((fact) => {
                  const value = perServing[fact.key];
                  const goal = dailyGoals[fact.key];
                  return (
                    <View key={fact.key} style={styles.nutritionRow}>
                      <View style={styles.nutritionHeader}>
                        <Text style={styles.nutritionLabel}>{fact.label}</Text>
                        <Text style={styles.nutritionValue}>
                          {value} {fact.unit} · meta {goal} {fact.unit}
                        </Text>
                      </View>
                      <ProgressBar progress={goal > 0 ? value / goal : 0} />
                    </View>
                  );
                })}

              {!nutritionLoading && !nutritionError && missingData.length > 0 && (
                <Text style={styles.hint}>
                  Dados incompletos para: {missingData.map((m) => m.name).join(', ')}
                </Text>
              )}

              {/* US-060 — estimated cost per serving. Not a real pricing API:
                  a flat mock price per ingredient category, overridable with
                  a custom price per ingredient (see api/recipes.ts's
                  getCostEstimate doc comment). */}
              <View style={styles.costSection}>
                <Text style={styles.sectionLabel}>CUSTO ESTIMADO POR PORÇÃO</Text>
                {costEstimateLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
                {!costEstimateLoading && costEstimateError && (
                  <Text style={styles.hint}>{costEstimateError}</Text>
                )}
                {!costEstimateLoading && !costEstimateError && costEstimate && (
                  <>
                    <Text style={styles.costValue}>
                      R$ {costEstimate.costPerServing.toFixed(2)} / porção
                    </Text>
                    <Text style={styles.costSubtext}>
                      Total estimado da receita: R$ {costEstimate.totalCost.toFixed(2)} ({costEstimate.servings}{' '}
                      porções). Estimativa aproximada — preço fixo por categoria de ingrediente, não uma cotação
                      real de mercado.
                    </Text>
                    {!costEstimate.complete && (
                      <View style={styles.incompleteBox}>
                        <Text style={styles.incompleteTitle}>
                          Estimativa incompleta — sem preço específico para:
                        </Text>
                        {costEstimate.incompleteFor.map((name) => (
                          <View key={name} style={styles.customPriceRow}>
                            <Text style={styles.customPriceLabel} numberOfLines={1}>
                              {name}
                            </Text>
                            <TextInput
                              value={customPriceDrafts[name] ?? ''}
                              onChangeText={(text) =>
                                setCustomPriceDrafts((prev) => ({ ...prev, [name]: text }))
                              }
                              placeholder="R$"
                              placeholderTextColor={colors.textTertiary}
                              keyboardType="numeric"
                              style={styles.customPriceInput}
                            />
                            <Pressable
                              onPress={() => handleSaveCustomPrice(name)}
                              disabled={savingCustomPrice === name}
                              hitSlop={8}
                            >
                              {savingCustomPrice === name ? (
                                <ActivityIndicator size="small" color={colors.ink} />
                              ) : (
                                <Feather name="check" size={16} color={colors.ink} />
                              )}
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}
                  </>
                )}
              </View>
            </View>
          )}

          {/* US-049 — always visible (not tab-gated) so reopening the recipe shows existing notes automatically. */}
          <View style={styles.notesSection}>
            <Text style={styles.sectionLabel}>MINHAS ANOTAÇÕES</Text>
            {notesLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
            {!notesLoading &&
              notes.map((note) =>
                editingNoteId === note.id ? (
                  <View key={note.id} style={styles.noteRow}>
                    <TextInput
                      value={editingNoteText}
                      onChangeText={setEditingNoteText}
                      multiline
                      style={styles.noteInput}
                      autoFocus
                    />
                    <View style={styles.noteActionsRow}>
                      <Pressable onPress={handleCancelEditNote} hitSlop={8}>
                        <Text style={styles.noteActionText}>Cancelar</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleSaveEditNote(note.id)}
                        disabled={savingNoteId === note.id}
                        hitSlop={8}
                      >
                        <Text style={styles.noteActionTextPrimary}>
                          {savingNoteId === note.id ? 'Salvando...' : 'Salvar'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View key={note.id} style={styles.noteRow}>
                    <Text style={styles.noteText}>{note.text}</Text>
                    <View style={styles.noteActionsRow}>
                      <Pressable onPress={() => handleStartEditNote(note)} hitSlop={8}>
                        <Feather name="edit-2" size={14} color={colors.textSecondary} />
                      </Pressable>
                      <Pressable onPress={() => handleDeleteNote(note.id)} hitSlop={8}>
                        <Feather name="trash-2" size={14} color={colors.danger} />
                      </Pressable>
                    </View>
                  </View>
                )
              )}
            {!notesLoading && notes.length === 0 && (
              <Text style={styles.hint}>Nenhuma anotação ainda — suas anotações são só suas, nunca visíveis a outros usuários.</Text>
            )}
            <View style={styles.newNoteRow}>
              <TextInput
                value={newNoteText}
                onChangeText={setNewNoteText}
                placeholder="Adicionar uma anotação..."
                placeholderTextColor={colors.textTertiary}
                multiline
                style={styles.noteInput}
              />
              <Button
                label="Adicionar"
                variant="secondary"
                onPress={handleAddNote}
                disabled={!newNoteText.trim() || addingNote}
                loading={addingNote}
                style={styles.addNoteButton}
              />
            </View>
          </View>

          {/* US-052 — "Tags da comunidade": votes from OTHER users (never your own recipe, input hidden below for the owner). */}
          <View style={styles.tagsSection}>
            <Text style={styles.sectionLabel}>TAGS DA COMUNIDADE</Text>
            <View style={styles.tagsWrap}>
              {tags.map((t) => (
                <Badge key={t.tag} label={t.tag} tone="muted" />
              ))}
              {tags.length === 0 && (
                <Text style={styles.hint}>Nenhuma tag da comunidade ainda para esta receita.</Text>
              )}
            </View>
            {!isOwner && (
              <View style={styles.newTagRow}>
                <TextInput
                  value={newTagText}
                  onChangeText={setNewTagText}
                  placeholder="+ sugerir tag (ex: rápido, econômico)"
                  placeholderTextColor={colors.textTertiary}
                  style={styles.newTagInput}
                />
                <Button
                  label="Sugerir"
                  variant="secondary"
                  onPress={handleSuggestTag}
                  disabled={!newTagText.trim() || suggestingTag}
                  loading={suggestingTag}
                  style={styles.suggestTagButton}
                />
              </View>
            )}
            {!!tagError && <Text style={styles.scaleWarning}>{tagError}</Text>}
          </View>

          {(!recipe.course || recipe.course === 'principal') && (accompanimentsLoading || accompaniments.length > 0) && (
            <View style={styles.accompanimentsSection}>
              <Text style={styles.sectionLabel}>ACOMPANHAMENTOS SUGERIDOS</Text>
              {accompanimentsLoading ? (
                <ActivityIndicator color={colors.ink} style={styles.spinner} />
              ) : (
                accompaniments.map((a) => (
                  <View key={a.id} style={styles.accompanimentRow}>
                    <Placeholder glyph={a.glyph} imageUrl={a.imageUrl} rounded style={styles.accompanimentThumb} />
                    <Pressable
                      style={styles.accompanimentInfo}
                      onPress={() => navigation.navigate('RecipeDetail', { recipeId: a.id })}
                    >
                      <Text style={styles.accompanimentTitle}>{a.title}</Text>
                      <Text style={styles.accompanimentMeta}>
                        {a.durationMin} min · {a.difficulty}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.accompanimentAddButton} onPress={() => openAccompanimentPicker(a)}>
                      <Feather name="plus" size={16} color={colors.white} />
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          )}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.footer}>
        <Button label="Iniciar preparo guiado" onPress={handleStartGuidedCooking} />
        <Button
          label="Modo vídeo (narrado)"
          variant="secondary"
          onPress={() => navigation.navigate('RecipeVideoMode', { recipeId: recipe.id })}
          style={styles.videoModeButton}
        />
      </SafeAreaView>

      <Modal visible={!!activeIngredient} transparent animationType="slide">
        <Pressable style={styles.modalBackdrop} onPress={closeSubstitutionSheet} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>Falta na sua despensa</Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>
            Substituir: {activeIngredient?.name}
          </Text>
          {subLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
          {!subLoading && substitutions.length === 0 ? (
            <Text style={styles.hint}>
              {subMessage ?? 'Nenhuma substituição sugerida disponível para este item.'}
            </Text>
          ) : (
            !subLoading &&
            // US-042 — order comes from the backend (pantry-have first, then
            // confidence as a flavor/texture-preservation tie-break); the
            // client never re-sorts this list.
            substitutions.map((sub, index) => (
              <Pressable
                key={sub.name}
                style={[styles.subCard, index === 0 && styles.subCardHighlighted]}
                onPress={() => handlePickSubstitution(sub)}
              >
                <View style={styles.subCardText}>
                  <View style={styles.subNameRow}>
                    <Text style={styles.subName}>{sub.name}</Text>
                    {/* US-043 — this account's own most recent choice for this ingredient, in any recipe. */}
                    {sub.previouslyUsed && <Badge label="Já usei antes" tone="muted" />}
                    {sub.inPantry && <Badge label="Você já tem" tone="muted" />}
                  </View>
                  <Text style={styles.subDescription}>{sub.description}</Text>
                </View>
                <Text style={styles.subConfidence}>{sub.confidence}</Text>
              </Pressable>
            ))
          )}
          <Text style={styles.sheetFooterHint}>
            Baseado na função culinária, sabor e proporção do ingrediente
          </Text>
        </SafeAreaView>
      </Modal>

      <Modal visible={!!addingAccompaniment} transparent animationType="slide" onRequestClose={() => setAddingAccompaniment(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setAddingAccompaniment(null)} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>Adicionar ao planejamento</Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>{addingAccompaniment?.title}</Text>

          <Text style={styles.pickerGroupLabel}>DIA DA SEMANA</Text>
          <View style={styles.pickerChipsRow}>
            {ACCOMPANIMENT_WEEKDAYS.map((w) => (
              <Chip key={w} label={w} selected={pickerWeekday === w} onPress={() => setPickerWeekday(w)} />
            ))}
          </View>

          <Text style={[styles.pickerGroupLabel, styles.pickerGroupSpacing]}>REFEIÇÃO</Text>
          <View style={styles.pickerChipsRow}>
            {ACCOMPANIMENT_MEALS.map((m) => (
              <Chip key={m.key} label={m.label} selected={pickerMeal === m.key} onPress={() => setPickerMeal(m.key)} />
            ))}
          </View>

          <Button
            label="Adicionar ao planejamento"
            loading={addingToPlan}
            onPress={handleAddAccompanimentToPlan}
            style={styles.addToplanButton}
          />
        </SafeAreaView>
      </Modal>

      <Modal visible={equipmentSheetOpen} transparent animationType="slide" onRequestClose={closeEquipmentSheet}>
        <Pressable style={styles.modalBackdrop} onPress={closeEquipmentSheet} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>Adaptar receita</Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>Para outro equipamento</Text>

          <Text style={styles.pickerGroupLabel}>EQUIPAMENTO DESEJADO</Text>
          <View style={styles.pickerChipsRow}>
            {EQUIPMENT_LABELS.map((label) => (
              <Chip
                key={label}
                label={label}
                selected={targetEquipment === label}
                onPress={() => handlePickTargetEquipment(label)}
              />
            ))}
          </View>

          {adaptLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

          {!adaptLoading && adaptResult && adaptResult.ok && (
            <View style={styles.adaptResultBox}>
              <Text style={styles.hint}>
                De "{adaptResult.fromEquipment}" para "{adaptResult.targetEquipment}":
              </Text>
              {adaptResult.adaptedSteps.length === 0 ? (
                <Text style={styles.hint}>Nenhum passo com tempo ou temperatura para ajustar.</Text>
              ) : (
                adaptResult.adaptedSteps.map((adapted) => {
                  const stepIndex = recipe.steps.findIndex((s) => s.id === adapted.stepId);
                  return (
                    <View key={adapted.stepId} style={styles.adaptStepRow}>
                      <Text style={styles.stepNumber}>Passo {stepIndex + 1}</Text>
                      {adapted.timerSec != null && (
                        <Text style={styles.timerText}>Novo tempo: {formatTimerSec(adapted.timerSec)}</Text>
                      )}
                      {!!adapted.note && <Text style={styles.timerText}>{adapted.note}</Text>}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {!adaptLoading && adaptResult && !adaptResult.ok && (
            <Text style={styles.scaleWarning}>{adaptResult.message}</Text>
          )}
        </SafeAreaView>
      </Modal>

      <Modal
        visible={collectionSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCollectionSheetOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setCollectionSheetOpen(false)} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>Coleções</Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>Adicionar a uma coleção</Text>

          {collectionsLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
          {!collectionsLoading && collections.length === 0 && (
            <Text style={styles.hint}>
              Você ainda não tem coleções — crie uma na aba Receitas, em "Minhas coleções".
            </Text>
          )}
          {!collectionsLoading &&
            collections.map((c) => {
              const alreadyIn = c.recipeIds.includes(recipeId);
              return (
                <Pressable
                  key={c.id}
                  style={styles.pickerRow}
                  disabled={alreadyIn || addingToCollectionId === c.id}
                  onPress={() => handleAddToCollection(c.id)}
                >
                  <View style={styles.mealInfo}>
                    <Text style={styles.mealTitle}>{c.name}</Text>
                    <Text style={styles.mealMeta}>
                      {c.recipeIds.length} {c.recipeIds.length === 1 ? 'receita' : 'receitas'}
                    </Text>
                  </View>
                  {addingToCollectionId === c.id ? (
                    <ActivityIndicator color={colors.ink} />
                  ) : alreadyIn ? (
                    <Feather name="check" size={18} color={colors.textTertiary} />
                  ) : (
                    <Feather name="plus" size={18} color={colors.textTertiary} />
                  )}
                </Pressable>
              );
            })}
        </SafeAreaView>
      </Modal>

      {/* US-062 — "Compartilhar via QR code": generated LOCALLY (react-native-qrcode-svg
          renders the QR entirely on-device from the JSON string below — no network call),
          so it can be read by another device with no internet connection either. */}
      <Modal visible={qrSheetOpen} transparent animationType="slide" onRequestClose={() => setQrSheetOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setQrSheetOpen(false)} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>QR code</Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>Compartilhar via QR code</Text>
          <Text style={styles.hint}>
            Peça para a outra pessoa abrir "Ler QR code" ao criar uma nova receita e apontar a
            câmera para o código abaixo — funciona mesmo sem internet.
          </Text>
          {!!recipe && (
            <View style={styles.qrCodeBox}>
              <QRCode value={qrPayloadString} size={220} />
            </View>
          )}
          {qrPayloadTooLarge && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>
                Esta receita tem muitos ingredientes/passos — o QR code gerado pode ficar denso
                demais para ser lido de forma confiável pela câmera. Ele foi gerado mesmo assim;
                se a leitura falhar, tente aproximar melhor a câmera ou prefira compartilhar por
                link/arquivo.
              </Text>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errorHeader: {
    flexDirection: 'row',
    paddingHorizontal: spacing.l,
    paddingTop: spacing.s,
  },
  imageWrap: { height: 300, backgroundColor: colors.placeholder },
  image: { flex: 1, borderRadius: 0 },
  overlayActions: { flexDirection: 'row', gap: spacing.s },
  unsafeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    marginTop: spacing.l,
    padding: spacing.m,
    borderRadius: radii.m,
    // Mesmo estilo do status "Intolerante": vermelho claro translúcido.
    backgroundColor: 'rgba(156, 59, 52, 0.12)',
  },
  unsafeTextWrap: { flex: 1 },
  unsafeTitle: { fontSize: 14, fontWeight: '700', lineHeight: 19, color: colors.danger },
  unsafeDetail: { fontSize: 13, lineHeight: 18, color: colors.danger, marginTop: 2 },
  unknownBadge: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.s,
    marginTop: spacing.l,
    padding: spacing.m,
    borderRadius: radii.m,
    backgroundColor: colors.placeholder,
  },
  unknownText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  ratingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    marginTop: spacing.l,
  },
  ratingSummary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  ratingAverage: { fontSize: 15, fontWeight: '700', color: colors.ink },
  ratingCount: { fontSize: 13, color: colors.textSecondary, marginLeft: spacing.xs },
  ratingAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.black,
    borderRadius: radii.round,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  ratingActionText: { fontSize: 13, fontWeight: '600', color: colors.white },
  ratingActionIcon: { marginLeft: spacing.xs },
  imageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingTop: spacing.s,
  },
  body: { paddingHorizontal: spacing.l, paddingTop: spacing.l, paddingBottom: 140 },
  title: { marginTop: spacing.xs },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.m,
  },
  meta: { fontSize: 14, color: colors.textSecondary },
  likeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.s, alignSelf: 'flex-start' },
  likeCountText: { fontSize: 13, color: colors.textSecondary },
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
  stepperValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
    paddingHorizontal: spacing.s,
  },
  quickActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  quickScaleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: spacing.s,
    paddingHorizontal: spacing.m,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
  },
  quickScaleText: { fontSize: 12, fontWeight: '600', color: colors.ink },
  scaleWarning: {
    fontSize: 12,
    color: colors.danger,
    marginTop: spacing.s,
    lineHeight: 17,
  },
  adjustmentNote: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: spacing.s,
    lineHeight: 17,
  },
  safeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    marginTop: spacing.l,
    gap: 6,
  },
  safeText: { fontSize: 12, color: colors.ink },
  tabsRow: {
    flexDirection: 'row',
    marginTop: spacing.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  tabButton: { marginRight: spacing.xl, paddingBottom: spacing.m },
  tabLabel: { fontSize: 14, color: colors.textTertiary },
  tabLabelActive: { color: colors.ink, fontWeight: '600' },
  tabIndicator: { height: 2, backgroundColor: colors.black, marginTop: spacing.s },
  tabContent: { marginTop: spacing.l },
  notesSection: {
    marginTop: spacing.xl,
    paddingTop: spacing.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  noteRow: {
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  noteText: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  noteActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.l,
    marginTop: spacing.s,
  },
  noteActionText: { fontSize: 13, color: colors.textSecondary },
  noteActionTextPrimary: { fontSize: 13, color: colors.ink, fontWeight: '600' },
  noteInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    padding: spacing.m,
    minHeight: 60,
    fontSize: 14,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  newNoteRow: { marginTop: spacing.m },
  addNoteButton: { marginTop: spacing.s },
  spinner: { marginVertical: spacing.xl },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
    marginHorizontal: spacing.l,
  },
  infoText: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  ingredientRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.m },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.4,
    borderColor: colors.borderStrong,
    marginRight: spacing.m,
  },
  dotFilled: { backgroundColor: colors.black, borderColor: colors.black },
  ingredientText: { fontSize: 15, color: colors.ink, flex: 1 },
  ingredientMissing: { color: colors.textTertiary },
  usageHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: spacing.l + spacing.s,
    paddingBottom: spacing.s,
    marginTop: -spacing.xs,
  },
  usageHintText: { fontSize: 11, color: colors.textSecondary, fontStyle: 'italic', flexShrink: 1 },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.m,
  },
  accompanimentsSection: {
    marginTop: spacing.xl,
    paddingTop: spacing.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  accompanimentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.s,
  },
  accompanimentThumb: { width: 48, height: 48, borderRadius: radii.s, marginRight: spacing.m },
  accompanimentInfo: { flex: 1 },
  accompanimentTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  accompanimentMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  accompanimentAddButton: {
    width: 32,
    height: 32,
    borderRadius: radii.round,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.s,
  },
  pickerGroupLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  pickerGroupSpacing: { marginTop: spacing.l },
  pickerChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  addToplanButton: { marginTop: spacing.xl },
  hint: { fontSize: 12, color: colors.textTertiary, marginTop: spacing.s },
  addMissingButton: { marginTop: spacing.l },
  costSection: {
    marginTop: spacing.xl,
    paddingTop: spacing.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  costValue: { fontSize: 20, fontWeight: '600', color: colors.ink, marginBottom: spacing.xs },
  costSubtext: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing.m },
  incompleteBox: {
    backgroundColor: colors.placeholder,
    borderRadius: radii.s,
    padding: spacing.m,
  },
  incompleteTitle: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing.s },
  customPriceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.s },
  customPriceLabel: { flex: 1, fontSize: 13, color: colors.ink },
  customPriceInput: {
    width: 72,
    height: 32,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.s,
    fontSize: 13,
    color: colors.ink,
  },
  stepRow: {
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  stepNumber: { fontSize: 12, color: colors.textTertiary, marginBottom: spacing.xs },
  stepText: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  timerTag: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.s, gap: 6 },
  timerText: { fontSize: 12, color: colors.textSecondary },
  nutritionRow: { marginBottom: spacing.l },
  nutritionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.s,
  },
  nutritionLabel: { fontSize: 14, color: colors.ink },
  nutritionValue: { fontSize: 13, color: colors.textSecondary },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  videoModeButton: { marginTop: spacing.s },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radii.l,
    borderTopRightRadius: radii.l,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.s,
    paddingBottom: spacing.xl,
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
  qrCodeBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl },
  errorBox: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.m,
    padding: spacing.m,
    marginTop: spacing.s,
  },
  errorText: { fontSize: 12, color: colors.danger, lineHeight: 18 },
  subCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.l,
    marginBottom: spacing.m,
  },
  subCardHighlighted: { borderColor: colors.black },
  subCardText: { flex: 1, marginRight: spacing.m },
  subNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, flexWrap: 'wrap' },
  subName: { fontSize: 15, fontWeight: '600', color: colors.ink },
  subDescription: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  subConfidence: { fontSize: 12, fontWeight: '600', color: colors.ink },
  sheetFooterHint: { fontSize: 12, color: colors.textTertiary, marginTop: spacing.s },
  adaptResultBox: { marginTop: spacing.l },
  adaptStepRow: {
    paddingVertical: spacing.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  variantsSection: { marginTop: spacing.l },
  tagsSection: {
    marginTop: spacing.xl,
    paddingTop: spacing.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  newTagRow: { marginTop: spacing.m },
  newTagInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    padding: spacing.m,
    fontSize: 14,
    color: colors.ink,
  },
  suggestTagButton: { marginTop: spacing.s },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  mealInfo: { flex: 1 },
  mealTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  mealMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
});
