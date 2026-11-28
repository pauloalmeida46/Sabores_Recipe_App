import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Screen, Button, Chip, FormField } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import {
  checkDuplicate,
  createDraft,
  Difficulty,
  finalizeDraft,
  getRecipe,
  mergeRecipe,
  RecipeCategory,
  RecipeCreatePayload,
  RecipeDetailIngredient,
  RecipeDetailStep,
  RecipeIngredient,
  RecipeStep,
  updateRecipe,
  upsertDraft,
} from '../api/recipes';
import { uploadImage } from '../api/uploads';
import { setPlanMeal } from '../api/plan';
import { getProfile } from '../api/profile';
import {
  ALLERGENS,
  AllergenAnswer,
  AllergenDeclarations,
  AllergenKey,
  canonicalAllergenKey,
  detectAllergens,
} from '../utils/allergens';
import { resolveImageUrl } from '../api/config';
import { parseIngredientLine } from '../utils/parseIngredientLine';

interface IngredientRow {
  id: string;
  text: string;
  /** Edit mode: the ingredient as loaded, and the text it was shown as. Kept
   * so unchanged lines don't lose data the form doesn't display (allergens…). */
  original?: RecipeDetailIngredient;
  originalText?: string;
}

interface StepRow {
  id: string;
  text: string;
  /** Clock toggle: when on, this step starts a timer in guided cooking. */
  timerOn: boolean;
  timerMin: string;
  timerSec: string;
  /** "Cozinha suja" (US-032) grouping key, e.g. "Fogão"/"Forno" — free text, see GuidedCookingScreen's reorderForMessyKitchen. */
  stationLabel: string;
  original?: RecipeDetailStep;
}

let idCounter = 0;
const nextId = () => `draft-${idCounter++}`;

const newIngredientRow = (): IngredientRow => ({ id: nextId(), text: '' });
const newStepRow = (): StepRow => ({ id: nextId(), text: '', timerOn: false, timerMin: '', timerSec: '', stationLabel: '' });

function formatIngredientLine(ingredient: RecipeDetailIngredient): string {
  const quantity = String(ingredient.quantity).replace('.', ',');
  return ingredient.unit && ingredient.unit !== 'un'
    ? `${quantity} ${ingredient.unit} de ${ingredient.name}`
    : `${quantity} ${ingredient.name}`;
}

/** Same formatting as `formatIngredientLine`, but for an imported draft's ingredients (no `id` guaranteed). */
function formatImportedIngredientLine(ingredient: RecipeIngredient): string {
  const quantity = String(ingredient.quantity).replace('.', ',');
  return ingredient.unit && ingredient.unit !== 'un'
    ? `${quantity} ${ingredient.unit} de ${ingredient.name}`
    : `${quantity} ${ingredient.name}`;
}

function stepTimerSeconds(row: StepRow): number {
  const minutes = parseInt(row.timerMin, 10) || 0;
  const seconds = parseInt(row.timerSec, 10) || 0;
  return minutes * 60 + seconds;
}

const DIFFICULTY_OPTIONS: Difficulty[] = ['Fácil', 'Intermediário', 'Avançado'];
/** US-068 — "comida" (default) hides the drink-only fields below; "bebida" shows them. */
const CATEGORY_OPTIONS: { value: RecipeCategory; label: string }[] = [
  { value: 'comida', label: 'Comida' },
  { value: 'bebida', label: 'Bebida' },
];

const ANSWER_OPTIONS: { value: AllergenAnswer; label: string }[] = [
  { value: 'yes', label: 'Sim' },
  { value: 'no', label: 'Não' },
  { value: 'unknown', label: 'Não sei' },
];
const AUTOSAVE_INTERVAL_MS = 30000;

interface FormErrors {
  title?: string;
  cuisine?: string;
  ingredients?: string;
  steps?: string;
}

type DuplicateChoice = 'cancel' | 'saveAnyway' | 'merge';

function askDuplicateAction(existingTitle: string): Promise<DuplicateChoice> {
  return new Promise((resolve) => {
    Alert.alert(
      'Receita parecida encontrada',
      `Encontramos uma receita parecida: "${existingTitle}". O que você quer fazer?`,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve('cancel') },
        { text: 'Salvar mesmo assim', onPress: () => resolve('saveAnyway') },
        { text: 'Mesclar com a existente', onPress: () => resolve('merge') },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') }
    );
  });
}

export function NewRecipeFormScreen({ navigation, route }: RootScreenProps<'NewRecipeForm'>) {
  const photoUri = route.params?.photoUri;
  const editingId = route.params?.recipeId;
  const planSlot = route.params?.planSlot;
  // US-009: a link/text import lands here with pre-parsed fields to review —
  // everything below just seeds the usual blank-form state from it once, on
  // mount (via the lazy useState initializers); editing/saving stays unchanged.
  const importedDraft = route.params?.importedDraft;
  const isEditing = !!editingId;
  const [loadingRecipe, setLoadingRecipe] = useState(isEditing);
  // Edit mode: original prep/cook split, since the form only shows a total.
  const originalTimesRef = useRef<{ prepTimeMin: number; cookTimeMin: number } | null>(null);

  const [title, setTitle] = useState(importedDraft?.title ?? '');
  const [cuisine, setCuisine] = useState(importedDraft?.cuisine ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty>(importedDraft?.difficulty ?? 'Fácil');
  const [category, setCategory] = useState<RecipeCategory>('comida');
  const [alcoholContentText, setAlcoholContentText] = useState('');
  const [sugarRatioText, setSugarRatioText] = useState('');
  const [servingsText, setServingsText] = useState(
    importedDraft?.servings ? String(importedDraft.servings) : '1'
  );
  const [totalTimeText, setTotalTimeText] = useState(
    importedDraft?.totalTimeMin ? String(importedDraft.totalTimeMin) : ''
  );
  const [description, setDescription] = useState('');
  const [ingredients, setIngredients] = useState<IngredientRow[]>(
    importedDraft?.ingredients?.length
      ? importedDraft.ingredients.map((ing) => ({ id: nextId(), text: formatImportedIngredientLine(ing) }))
      : [newIngredientRow()]
  );
  const [steps, setSteps] = useState<StepRow[]>(
    importedDraft?.steps?.length
      ? importedDraft.steps.map((step) => ({ id: nextId(), text: step.text, timerOn: false, timerMin: '', timerSec: '', stationLabel: '' }))
      : [newStepRow()]
  );

  // Foto da receita: `imageUrl` é o caminho devolvido pelo backend após o
  // upload; `imagePreviewUri` é a imagem local, mostrada enquanto envia.
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imagePreviewUri, setImagePreviewUri] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);

  // Alergênicos: respostas escolhidas pelo usuário. Sem resposta manual, vale
  // o pré-preenchimento (ingrediente óbvio → "Sim") ou, senão, "Não sei".
  const [allergenAnswers, setAllergenAnswers] = useState<AllergenDeclarations>({});
  // O que a própria conta não pode comer — só esses itens são perguntados.
  // Os demais não aparecem, mas ainda são salvos: "Sim" se um ingrediente
  // óbvio indicar (protege quem tem essa alergia), senão "Não sei".
  const [blockedKeys, setBlockedKeys] = useState<Set<AllergenKey>>(new Set());
  const detectedAllergens = useMemo(() => detectAllergens(ingredients.map((row) => row.text)), [ingredients]);
  const answerFor = (key: AllergenKey): AllergenAnswer =>
    allergenAnswers[key] ?? (detectedAllergens.has(key) ? 'yes' : 'unknown');
  const askedAllergens = useMemo(() => ALLERGENS.filter((a) => blockedKeys.has(a.key)), [blockedKeys]);

  const [errors, setErrors] = useState<FormErrors>({});
  const [draftSaved, setDraftSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const draftIdRef = useRef<string | null>(null);

  const addIngredient = () => setIngredients((prev) => [...prev, newIngredientRow()]);
  const removeIngredient = (id: string) =>
    setIngredients((prev) => prev.filter((i) => i.id !== id));
  const updateIngredient = (id: string, text: string) =>
    setIngredients((prev) => prev.map((i) => (i.id === id ? { ...i, text } : i)));

  const addStep = () => setSteps((prev) => [...prev, newStepRow()]);
  const removeStep = (id: string) => setSteps((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev));
  const updateStep = (id: string, text: string) =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  const toggleStepTimer = (id: string) =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, timerOn: !s.timerOn } : s)));
  const updateStepTimer = (id: string, field: 'timerMin' | 'timerSec', value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, field === 'timerMin' ? 3 : 2);
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: digits } : s)));
  };
  const updateStepStation = (id: string, stationLabel: string) =>
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, stationLabel } : s)));

  /** Builds the recipe-schema-shaped payload from the current form state. */
  function buildPayload(): RecipeCreatePayload {
    const parsedIngredients: RecipeIngredient[] = ingredients
      .filter((row) => row.text.trim().length > 0)
      .map((row) => {
        // Unchanged line in edit mode: keep the ingredient exactly as it was.
        if (row.original && row.text === row.originalText) return row.original;
        const parsed = parseIngredientLine(row.text);
        const base = { id: row.id, name: parsed.name, quantity: parsed.quantity, unit: parsed.unit };
        // Same ingredient with a new amount: keep its allergen/scaling info.
        if (row.original && row.original.name.toLowerCase() === parsed.name.toLowerCase()) {
          return { ...row.original, ...base };
        }
        return base;
      });

    const ingredientIds = parsedIngredients.map((i) => i.id as string);

    const parsedSteps: RecipeStep[] = steps
      .filter((row) => row.text.trim().length > 0)
      .map((row) => ({
        id: row.id,
        text: row.text.trim(),
        // Simplificação: ainda não existe UI para marcar quais ingredientes
        // cada passo usa, então cada passo novo referencia todos os
        // ingredientes da receita (passos já existentes mantêm os seus).
        ingredientRefs: row.original
          ? row.original.ingredientRefs.filter((ref) => ingredientIds.includes(ref))
          : ingredientIds,
        stationLabel: row.stationLabel.trim() || undefined,
        timerSec: row.timerOn ? stepTimerSeconds(row) : undefined,
      }));

    const totalTimeMin = Math.max(0, Math.round(Number(totalTimeText.replace(',', '.')) || 0));
    const servings = Math.max(1, Math.round(Number(servingsText.replace(',', '.')) || 1));

    // A UI só tem um campo de "tempo total". Na criação, jogar tudo em
    // prepTimeMin e zerar cookTimeMin sempre satisfaz totalTimeMin >=
    // max(prep, cook); na edição, mantém a divisão original limitada ao total.
    const originalTimes = originalTimesRef.current;
    const prepTimeMin = originalTimes ? Math.min(originalTimes.prepTimeMin, totalTimeMin) : totalTimeMin;
    const cookTimeMin = originalTimes ? Math.min(originalTimes.cookTimeMin, totalTimeMin) : 0;

    return {
      title: title.trim(),
      cuisine: cuisine.trim(),
      imageUrl,
      difficulty,
      category,
      // Só fazem sentido pra "bebida", mas não custa nada enviar vazio/undefined pra "comida".
      alcoholContent: category === 'bebida' && alcoholContentText ? Number(alcoholContentText.replace(',', '.')) : undefined,
      sugarRatio: category === 'bebida' && sugarRatioText ? Number(sugarRatioText.replace(',', '.')) : undefined,
      servings,
      prepTimeMin,
      cookTimeMin,
      totalTimeMin,
      // "Informação completa" é calculada no backend a partir destas respostas.
      allergenDeclarations: Object.fromEntries(ALLERGENS.map((a) => [a.key, answerFor(a.key)])),
      ingredients: parsedIngredients,
      steps: parsedSteps,
    };
  }

  // Ref sempre com o payload mais recente, para o autosave (que roda num
  // setInterval criado uma única vez) conseguir ler o estado atual sem
  // recriar o interval a cada tecla digitada.
  const latestPayloadRef = useRef<RecipeCreatePayload>(buildPayload());
  latestPayloadRef.current = buildPayload();

  // Cria o rascunho assim que a tela monta. Se falhar (backend fora do ar),
  // não bloqueia o preenchimento local — só avisa uma vez no console.
  useEffect(() => {
    // Edição altera a receita direto (PUT), sem rascunho — e o autosave
    // abaixo não faz nada enquanto não houver rascunho.
    if (isEditing) return;
    let cancelled = false;
    // Imported draft: seed the very first autosave with the already-parsed
    // fields (see state initializers above) instead of starting from blank.
    createDraft(importedDraft ? buildPayload() : {})
      .then((draft) => {
        if (cancelled) return;
        draftIdRef.current = draft.id;
        setDraftSaved(true);
      })
      .catch((err) => {
        console.warn('[NewRecipeForm] Não foi possível criar o rascunho inicial:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [isEditing]);

  useEffect(() => {
    getProfile()
      .then((profile) => {
        const keys = profile.restrictions
          .filter((r) => r.active && r.allergenKey)
          .map((r) => canonicalAllergenKey(r.allergenKey as string))
          .filter((key): key is AllergenKey => !!key);
        setBlockedKeys(new Set(keys));
      })
      .catch(() => {
        // Só muda a ordem/destaque das perguntas — o formulário funciona sem.
      });
  }, []);

  // Modo edição: carrega a receita e preenche o formulário.
  useEffect(() => {
    if (!editingId) return;
    let cancelled = false;
    setLoadingRecipe(true);
    getRecipe(editingId)
      .then((recipe) => {
        if (cancelled) return;
        originalTimesRef.current = { prepTimeMin: recipe.prepTimeMin, cookTimeMin: recipe.cookTimeMin };
        setTitle(recipe.title);
        setCuisine(recipe.cuisine);
        setDifficulty(recipe.difficulty);
        setCategory(recipe.category ?? 'comida');
        setAlcoholContentText(recipe.alcoholContent != null ? String(recipe.alcoholContent) : '');
        setSugarRatioText(recipe.sugarRatio != null ? String(recipe.sugarRatio) : '');
        setServingsText(String(recipe.servings));
        setTotalTimeText(String(recipe.totalTimeMin));
        setImageUrl(recipe.imageUrl ?? null);
        // Só respostas definitivas; "não sei" volta a aceitar o pré-preenchimento.
        setAllergenAnswers(
          Object.fromEntries(
            Object.entries(recipe.allergenDeclarations ?? {}).filter(([, answer]) => answer !== 'unknown')
          )
        );
        setIngredients(
          recipe.ingredients.length > 0
            ? recipe.ingredients.map((ing) => {
                const text = formatIngredientLine(ing);
                return { id: ing.id, text, original: ing, originalText: text };
              })
            : [newIngredientRow()]
        );
        setSteps(
          recipe.steps.length > 0
            ? [...recipe.steps]
                .sort((a, b) => a.order - b.order)
                .map((step) => ({
                  id: step.id,
                  text: step.text,
                  timerOn: !!step.timerSec,
                  timerMin: step.timerSec ? String(Math.floor(step.timerSec / 60)) : '',
                  timerSec: step.timerSec && step.timerSec % 60 ? String(step.timerSec % 60) : '',
                  stationLabel: step.stationLabel ?? '',
                  original: step,
                }))
            : [newStepRow()]
        );
      })
      .catch((err) => {
        if (cancelled) return;
        Alert.alert('Erro ao carregar a receita', err instanceof Error ? err.message : 'Tente novamente.', [
          { text: 'OK', onPress: () => navigation.goBack() },
        ]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRecipe(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editingId, navigation]);

  // Autosave a cada ~30s, melhor-esforço (não interrompe o usuário em caso de erro).
  useEffect(() => {
    const interval = setInterval(() => {
      const draftId = draftIdRef.current;
      if (!draftId) return;
      upsertDraft(draftId, latestPayloadRef.current)
        .then(() => setDraftSaved(true))
        .catch((err) => {
          console.warn('[NewRecipeForm] Falha no autosave do rascunho:', err);
        });
    }, AUTOSAVE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  async function pickImage(source: 'camera' | 'library') {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permissão necessária',
        source === 'camera'
          ? 'Precisamos de acesso à câmera para fotografar o prato.'
          : 'Precisamos de acesso às suas fotos para escolher a imagem da receita.'
      );
      return;
    }

    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [16, 10],
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    const previousUrl = imageUrl;
    const previousPreview = imagePreviewUri;
    setImagePreviewUri(asset.uri);
    setImageUploading(true);
    try {
      const url = await uploadImage({ uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName });
      setImageUrl(url);
    } catch (err) {
      // Volta para a foto anterior (ou nenhuma) se o envio falhar.
      setImageUrl(previousUrl);
      setImagePreviewUri(previousPreview);
      Alert.alert('Erro ao enviar a foto', err instanceof Error ? err.message : 'Tente novamente.');
    } finally {
      setImageUploading(false);
    }
  }

  function handleImagePress() {
    Alert.alert('Foto da receita', 'Como você quer adicionar a foto?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Tirar foto', onPress: () => pickImage('camera') },
      { text: 'Escolher da galeria', onPress: () => pickImage('library') },
    ]);
  }

  function removeImage() {
    setImageUrl(null);
    setImagePreviewUri(null);
  }

  function validate(): FormErrors {
    const next: FormErrors = {};
    if (!title.trim()) next.title = 'Título é obrigatório.';
    if (!cuisine.trim()) next.cuisine = 'Cozinha/estilo é obrigatório.';
    if (!ingredients.some((row) => row.text.trim().length > 0)) {
      next.ingredients = 'Adicione ao menos um ingrediente.';
    }
    if (!steps.some((row) => row.text.trim().length > 0)) {
      next.steps = 'Adicione ao menos um passo do modo de preparo.';
    } else {
      const badTimer = steps.findIndex(
        (row) => row.text.trim().length > 0 && row.timerOn && stepTimerSeconds(row) <= 0
      );
      if (badTimer >= 0) {
        next.steps = `Defina a duração do timer do passo ${badTimer + 1} (ou desligue o relógio).`;
      }
    }
    return next;
  }

  // Depois de criar uma receita, vai para a aba Receitas (que recarrega ao
  // ganhar foco) em vez de voltar para a tela de opções de cadastro.
  function goToRecipes() {
    navigation.popTo('Tabs', { screen: 'Recipes' });
  }

  /** Após criar a receita: se veio do Planejamento, coloca ela na refeição
   * escolhida e volta pra lá; senão, vai para a aba Receitas. */
  async function finishCreate(recipeId: string) {
    if (!planSlot) {
      goToRecipes();
      return;
    }
    try {
      await setPlanMeal(planSlot.weekday, planSlot.meal, recipeId);
    } catch (err) {
      Alert.alert(
        'Receita salva',
        'A receita foi criada, mas não foi possível adicioná-la ao planejamento. Adicione pela tela de Planejamento.'
      );
    }
    navigation.popTo('Tabs', { screen: 'Plan' });
  }

  async function handleSave() {
    if (imageUploading) {
      Alert.alert('Aguarde', 'A foto da receita ainda está sendo enviada.');
      return;
    }

    const validation = validate();
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSaving(true);
    try {
      const payload = buildPayload();

      if (editingId) {
        await updateRecipe(editingId, payload);
        navigation.goBack();
        return;
      }

      let draftId = draftIdRef.current;
      if (!draftId) {
        // Criação inicial do rascunho falhou (backend indisponível na
        // montagem da tela) — tenta de novo agora, antes de salvar.
        const draft = await createDraft(payload);
        draftId = draft.id;
        draftIdRef.current = draft.id;
      } else {
        await upsertDraft(draftId, payload);
      }
      setDraftSaved(true);

      const duplicateResult = await checkDuplicate({
        title: payload.title,
        ingredients: payload.ingredients.map((i) => ({ name: i.name })),
        steps: payload.steps.map((s) => ({ text: s.text })),
      });

      const topCandidate = duplicateResult.candidates[0];

      if (topCandidate?.possibleDuplicate) {
        const choice = await askDuplicateAction(topCandidate.recipe.title);
        if (choice === 'cancel') {
          setSaving(false);
          return;
        }
        if (choice === 'merge') {
          await mergeRecipe(
            topCandidate.recipe.id,
            { title: payload.title, ingredients: payload.ingredients, steps: payload.steps },
            { title: 'keepDraft', mergeIngredients: 'union', mergeSteps: 'union' }
          );
          await finishCreate(topCandidate.recipe.id);
          return;
        }
        // 'saveAnyway' segue direto para o finalize abaixo.
      }

      const created = await finalizeDraft(draftId);
      await finishCreate(created.id);
    } catch (err) {
      Alert.alert('Erro ao salvar', err instanceof Error ? err.message : 'Erro inesperado ao salvar a receita.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Feather name="x" size={22} color={colors.ink} />
        </Pressable>
        <Text style={typography.cardTitleSmall}>{isEditing ? 'Editar Receita' : 'Nova Receita'}</Text>
        <Text style={styles.draftLabel}>{!isEditing && draftSaved ? 'rascunho salvo' : ''}</Text>
      </View>

      {loadingRecipe ? (
        <View style={styles.loadingFill}>
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : (
      <>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!!photoUri && (
          <>
            <Image source={{ uri: photoUri }} style={styles.photoPreview} />
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>
                O reconhecimento automático de texto ainda não está disponível nesta versão do
                app — a foto fica como referência visual, mas os campos abaixo precisam ser
                preenchidos manualmente.
              </Text>
            </View>
          </>
        )}

        <Text style={styles.fieldLabel}>FOTO DA RECEITA</Text>
        {imagePreviewUri || imageUrl ? (
          <View style={styles.coverWrap}>
            <Image
              source={{ uri: imagePreviewUri ?? resolveImageUrl(imageUrl) }}
              style={styles.coverImage}
              resizeMode="cover"
            />
            {imageUploading ? (
              <View style={styles.coverOverlay}>
                <ActivityIndicator color={colors.white} />
                <Text style={styles.coverOverlayText}>Enviando foto...</Text>
              </View>
            ) : (
              <View style={styles.coverActions}>
                <Pressable style={styles.coverAction} onPress={handleImagePress}>
                  <Feather name="refresh-cw" size={14} color={colors.ink} />
                  <Text style={styles.coverActionText}>Trocar</Text>
                </Pressable>
                <Pressable style={styles.coverAction} onPress={removeImage}>
                  <Feather name="trash-2" size={14} color={colors.danger} />
                  <Text style={[styles.coverActionText, styles.coverActionDanger]}>Remover</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.coverPicker, pressed && styles.coverPickerPressed]}
            onPress={handleImagePress}
            accessibilityRole="button"
            accessibilityLabel="Adicionar foto da receita"
          >
            <View style={styles.coverIcon}>
              <Feather name="camera" size={22} color={colors.white} />
            </View>
            <Text style={styles.coverPickerTitle}>Adicionar foto da receita</Text>
            <Text style={styles.coverPickerHint}>Toque para tirar uma foto ou escolher da galeria</Text>
          </Pressable>
        )}

        <View style={styles.fieldSpacing} />
        <FormField
          label="Título"
          value={title}
          onChangeText={setTitle}
          placeholder="Nome da receita"
          error={errors.title}
        />

        <Text style={styles.fieldLabel}>DESCRIÇÃO</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Uma breve descrição da receita..."
          placeholderTextColor={colors.textTertiary}
          multiline
          style={[styles.input, styles.textarea]}
        />

        <View style={[styles.row, styles.fieldSpacing]}>
          <View style={styles.flex1}>
            <FormField
              label="Cozinha / Estilo"
              value={cuisine}
              onChangeText={setCuisine}
              placeholder="Cozinha Caseira"
              error={errors.cuisine}
            />
          </View>
          <View style={[styles.flex1, styles.rowGap]}>
            <FormField
              label="Porções"
              value={servingsText}
              onChangeText={setServingsText}
              keyboardType="numeric"
              placeholder="1"
            />
          </View>
        </View>

        <FormField
          label="Tempo total (minutos)"
          value={totalTimeText}
          onChangeText={setTotalTimeText}
          keyboardType="numeric"
          placeholder="40"
        />

        <Text style={styles.fieldLabel}>DIFICULDADE</Text>
        <View style={styles.chipsRow}>
          {DIFFICULTY_OPTIONS.map((option) => (
            <Chip
              key={option}
              label={option}
              selected={difficulty === option}
              onPress={() => setDifficulty(option)}
            />
          ))}
        </View>

        <Text style={[styles.fieldLabel, styles.fieldSpacing]}>CATEGORIA</Text>
        <View style={styles.chipsRow}>
          {CATEGORY_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={category === option.value}
              onPress={() => setCategory(option.value)}
            />
          ))}
        </View>
        {category === 'bebida' && (
          <View style={[styles.row, styles.fieldSpacing]}>
            <View style={[styles.flex1, styles.rowGap]}>
              <FormField
                label="Teor alcoólico (% ABV)"
                value={alcoholContentText}
                onChangeText={setAlcoholContentText}
                keyboardType="numeric"
                placeholder="ex.: 12"
              />
            </View>
            <View style={styles.flex1}>
              <FormField
                label="Açúcar (g por porção)"
                value={sugarRatioText}
                onChangeText={setSugarRatioText}
                keyboardType="numeric"
                placeholder="ex.: 8"
              />
            </View>
          </View>
        )}

        <Text style={[styles.fieldLabel, styles.fieldSpacing]}>INGREDIENTES</Text>
        {!!errors.ingredients && <Text style={styles.sectionError}>{errors.ingredients}</Text>}
        {ingredients.map((ingredient) => (
          <View key={ingredient.id} style={styles.listRow}>
            <TextInput
              value={ingredient.text}
              onChangeText={(text) => updateIngredient(ingredient.id, text)}
              placeholder="ex.: 320 g de arroz arbório"
              placeholderTextColor={colors.textTertiary}
              style={styles.listInput}
            />
            <Pressable onPress={() => removeIngredient(ingredient.id)} hitSlop={8}>
              <Feather name="x" size={16} color={colors.textTertiary} />
            </Pressable>
          </View>
        ))}
        <Pressable style={styles.dashedButton} onPress={addIngredient}>
          <Text style={styles.dashedButtonText}>+ Adicionar ingrediente</Text>
        </Pressable>

        {askedAllergens.length > 0 && (
          <>
            <Text style={[styles.fieldLabel, styles.fieldSpacing]}>A RECEITA CONTÉM…</Text>
            <Text style={styles.allergenIntro}>
              Marque a resposta correta para não correr o risco de comer algum alimento prejudicial à sua
              saúde.
            </Text>
            {askedAllergens.map((allergen) => {
              const answer = answerFor(allergen.key);
              const hits = detectedAllergens.get(allergen.key);
              return (
                <View key={allergen.key} style={[styles.allergenRow, hits && styles.allergenRowDetected]}>
                  <View style={styles.allergenHeader}>
                    <Text style={styles.allergenLabel}>{allergen.label}</Text>
                    {hits && <Text style={styles.allergenWarning}>você não pode comer</Text>}
                  </View>
                  {hits ? (
                    <Text style={[styles.allergenDetected, answer === 'no' && styles.allergenConflict]}>
                      {answer === 'no' ? 'Atenção: ' : ''}detectado em "{hits[0]}"
                      {hits.length > 1 ? ` e mais ${hits.length - 1}` : ''}
                    </Text>
                  ) : (
                    <Text style={styles.allergenHint}>{allergen.hint}</Text>
                  )}
                  <View style={styles.answerRow}>
                    {ANSWER_OPTIONS.map((option) => {
                      const active = answer === option.value;
                      return (
                        <Pressable
                          key={option.value}
                          onPress={() => setAllergenAnswers((prev) => ({ ...prev, [allergen.key]: option.value }))}
                          style={[styles.answerOption, active && styles.answerOptionActive]}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                        >
                          <Text style={[styles.answerText, active && styles.answerTextActive]}>{option.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
            <Text style={styles.allergenProgress}>
              {askedAllergens.filter((a) => answerFor(a.key) !== 'unknown').length} de {askedAllergens.length}{' '}
              respondidos
            </Text>
          </>
        )}

        <Text style={[styles.fieldLabel, styles.fieldSpacing]}>MODO DE PREPARO</Text>
        {!!errors.steps && <Text style={styles.sectionError}>{errors.steps}</Text>}
        {steps.map((step, index) => (
          <View key={step.id} style={styles.stepCard}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepLabel}>Passo {index + 1}</Text>
              <View style={styles.stepHeaderActions}>
                <Pressable
                  onPress={() => toggleStepTimer(step.id)}
                  style={[styles.timerToggle, step.timerOn && styles.timerToggleOn]}
                  hitSlop={6}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: step.timerOn }}
                  accessibilityLabel={`Timer do passo ${index + 1}`}
                >
                  <Feather name="clock" size={14} color={step.timerOn ? colors.white : colors.textTertiary} />
                  <Text style={[styles.timerToggleText, step.timerOn && styles.timerToggleTextOn]}>
                    {step.timerOn ? 'Timer ligado' : 'Timer'}
                  </Text>
                </Pressable>
                {steps.length > 1 && (
                  <Pressable onPress={() => removeStep(step.id)} hitSlop={8}>
                    <Feather name="x" size={16} color={colors.textTertiary} />
                  </Pressable>
                )}
              </View>
            </View>
            <TextInput
              value={step.text}
              onChangeText={(text) => updateStep(step.id, text)}
              multiline
              placeholder="Descreva este passo..."
              placeholderTextColor={colors.textTertiary}
              style={styles.stepInput}
            />
            {step.timerOn && (
              <View style={styles.timerRow}>
                <Text style={styles.timerRowLabel}>Duração</Text>
                <TextInput
                  value={step.timerMin}
                  onChangeText={(value) => updateStepTimer(step.id, 'timerMin', value)}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={colors.textTertiary}
                  style={styles.timerInput}
                  maxLength={3}
                />
                <Text style={styles.timerUnit}>min</Text>
                <TextInput
                  value={step.timerSec}
                  onChangeText={(value) => updateStepTimer(step.id, 'timerSec', value)}
                  keyboardType="number-pad"
                  placeholder="00"
                  placeholderTextColor={colors.textTertiary}
                  style={styles.timerInput}
                  maxLength={2}
                />
                <Text style={styles.timerUnit}>seg</Text>
              </View>
            )}
            {step.timerOn && (
              <Text style={styles.timerHint}>O timer começa sozinho neste passo no modo de preparo.</Text>
            )}
            <View style={styles.stationRow}>
              <Text style={styles.stationRowLabel}>Estação (opcional)</Text>
              <TextInput
                value={step.stationLabel}
                onChangeText={(value) => updateStepStation(step.id, value)}
                placeholder="ex.: Fogão, Forno, Batedeira"
                placeholderTextColor={colors.textTertiary}
                style={styles.stationInput}
              />
            </View>
            {!!step.stationLabel && (
              <Text style={styles.timerHint}>
                Usada pelo modo "Cozinha suja" no preparo guiado para agrupar passos da mesma estação.
              </Text>
            )}
          </View>
        ))}
        <Pressable style={styles.dashedButton} onPress={addStep}>
          <Text style={styles.dashedButtonText}>+ Adicionar passo</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerHint}>Validação automática antes de salvar</Text>
        <Button label="Salvar" style={styles.saveButton} onPress={handleSave} loading={saving} disabled={saving} />
      </View>
      </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
  },
  draftLabel: { fontSize: 12, color: colors.textTertiary },
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  photoPreview: {
    width: '100%',
    height: 180,
    borderRadius: radii.l,
    backgroundColor: colors.placeholder,
    marginBottom: spacing.m,
  },
  coverPicker: {
    height: 170,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: radii.l,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.l,
  },
  coverPickerPressed: { backgroundColor: colors.placeholder },
  coverIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.round,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.m,
  },
  coverPickerTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  coverPickerHint: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xs, textAlign: 'center' },
  coverWrap: {
    height: 200,
    borderRadius: radii.l,
    overflow: 'hidden',
    backgroundColor: colors.placeholder,
  },
  coverImage: { width: '100%', height: '100%' },
  coverOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverOverlayText: { color: colors.white, fontSize: 13, marginTop: spacing.s },
  coverActions: {
    position: 'absolute',
    right: spacing.m,
    bottom: spacing.m,
    flexDirection: 'row',
    gap: spacing.s,
  },
  coverAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.white,
    borderRadius: radii.round,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  coverActionText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  coverActionDanger: { color: colors.danger },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
    marginBottom: spacing.l,
  },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  fieldLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  fieldSpacing: { marginTop: spacing.l },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    fontSize: 15,
    color: colors.ink,
  },
  textarea: { minHeight: 70, textAlignVertical: 'top' },
  row: { flexDirection: 'row' },
  flex1: { flex: 1 },
  rowGap: { marginLeft: spacing.m },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  sectionError: { fontSize: 12, color: colors.danger, marginBottom: spacing.s },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  listInput: { flex: 1, fontSize: 15, color: colors.ink, paddingVertical: spacing.s },
  dashedButton: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingVertical: spacing.l,
    alignItems: 'center',
    marginTop: spacing.m,
  },
  dashedButtonText: { fontSize: 14, color: colors.textTertiary },
  stepCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.l,
    marginTop: spacing.m,
  },
  loadingFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  allergenIntro: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginBottom: spacing.m },
  allergenRow: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.s,
  },
  allergenHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  allergenLabel: { fontSize: 15, fontWeight: '600', color: colors.ink },
  allergenHint: { fontSize: 12, color: colors.textTertiary, marginTop: 2 },
  // Um ingrediente digitado bate com algo que a pessoa não pode comer: destaca em vermelho.
  allergenRowDetected: { borderColor: colors.danger, borderWidth: 1.5 },
  allergenWarning: { fontSize: 11, fontWeight: '600', color: colors.danger },
  allergenDetected: { fontSize: 12, color: colors.danger, marginTop: 2 },
  allergenConflict: { fontWeight: '700' },
  answerRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.s },
  answerOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingVertical: spacing.s,
    alignItems: 'center',
  },
  answerOptionActive: { backgroundColor: colors.black, borderColor: colors.black },
  answerText: { fontSize: 13, color: colors.ink },
  answerTextActive: { color: colors.white, fontWeight: '600' },
  allergenProgress: { fontSize: 12, color: colors.textTertiary, marginTop: spacing.xs },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.s,
  },
  stepHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  stepLabel: { fontSize: 12, color: colors.textTertiary },
  timerToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.round,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs + 2,
  },
  timerToggleOn: { backgroundColor: colors.black, borderColor: colors.black },
  timerToggleText: { fontSize: 12, fontWeight: '600', color: colors.textTertiary },
  timerToggleTextOn: { color: colors.white },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.m,
    paddingTop: spacing.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  timerRowLabel: { fontSize: 13, color: colors.textSecondary, marginRight: spacing.m },
  timerInput: {
    minWidth: 48,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.s,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'center',
  },
  timerUnit: { fontSize: 13, color: colors.textSecondary, marginLeft: spacing.xs, marginRight: spacing.m },
  timerHint: { fontSize: 12, color: colors.textTertiary, marginTop: spacing.s },
  stationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.m,
    paddingTop: spacing.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  stationRowLabel: { fontSize: 13, color: colors.textSecondary, marginRight: spacing.m },
  stationInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.s,
    paddingVertical: spacing.s,
    fontSize: 14,
    color: colors.ink,
  },
  stepInput: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  footerHint: { fontSize: 12, color: colors.textTertiary, flex: 1, marginRight: spacing.m },
  saveButton: { paddingHorizontal: spacing.xl, minHeight: 48 },
});
