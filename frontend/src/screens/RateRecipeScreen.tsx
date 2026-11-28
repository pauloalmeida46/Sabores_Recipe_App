import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Screen, Placeholder, Button } from '../components';
import {
  getRecipe,
  getVariantRating,
  patchCookHistoryEntry,
  saveRating,
  saveVariantRating,
  MeasureFeedback,
  PerceivedDifficulty,
  RecipeDetail,
  RecipeRating,
} from '../api/recipes';
import { uploadImage } from '../api/uploads';
import { resolveImageUrl } from '../api/config';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';

const DIFFICULTY_OPTIONS: PerceivedDifficulty[] = ['Mais fácil', 'Como esperado', 'Mais difícil'];
const MEASURE_FEEDBACK_OPTIONS: Array<{ value: MeasureFeedback; label: string }> = [
  { value: 'too_little', label: 'Tinha pouco' },
  { value: 'correct', label: 'Estava certo' },
  { value: 'too_much', label: 'Tinha muito' },
];

export function RateRecipeScreen({ navigation, route }: RootScreenProps<'RateRecipe'>) {
  const recipeId = route.params.recipeId;
  // US-048 — only present when this screen opened right after completing a
  // guided-cooking session; gates the "anotação do preparo"/foto section
  // below, since there's no CookHistoryEntry to attach them to otherwise.
  const historyEntryId = route.params.historyEntryId;
  // US-055 — when set, this screen rates THAT saved variant instead of the
  // base recipe, keeping a separate rating history per version.
  const variantId = route.params.variantId;
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [myRating, setMyRating] = useState<RecipeRating | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [difficulty, setDifficulty] = useState<PerceivedDifficulty>('Como esperado');
  const [timeSpent, setTimeSpent] = useState('');
  const [comment, setComment] = useState('');
  // US-034 — optional; stays undefined (unanswered) unless the user taps a choice (AC2).
  const [measureFeedback, setMeasureFeedback] = useState<MeasureFeedback | undefined>(undefined);
  // US-048 — optional note/photo attached to the CookHistoryEntry (not the
  // rating itself — see cook-history.service.ts's doc comment on why these
  // aren't merged with the rating's own `comment` field).
  const [historyNote, setHistoryNote] = useState('');
  const [historyPhotoUrl, setHistoryPhotoUrl] = useState<string | null>(null);
  // US-006 — "sobrou comida?" checkbox, feeds leftover-reuse suggestions.
  const [hadLeftovers, setHadLeftovers] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const isUpdate = !!myRating;

  // Load from the API (not the static seed data) so recipes the user just
  // created are found too.
  useEffect(() => {
    setLoading(true);
    setError(null);
    Promise.all([getRecipe(recipeId), variantId ? getVariantRating(recipeId, variantId) : Promise.resolve(null)])
      .then(([data, variantRatingResult]) => {
        setRecipe(data);
        // Already rated: open with the saved rating so it can be changed.
        // When a variant is selected, its OWN rating is what's edited here —
        // never the base recipe's (see cooking.service.ts's variant-rating methods).
        const mine = variantId ? variantRatingResult?.rating ?? null : data.myRating;
        setMyRating(mine);
        if (mine) {
          setRating(mine.stars);
          setDifficulty(mine.perceivedDifficulty);
          setTimeSpent(mine.timeSpentMin ? String(mine.timeSpentMin) : '');
          setComment(mine.comment);
          setMeasureFeedback(mine.measureFeedback);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar a receita.');
      })
      .finally(() => setLoading(false));
  }, [recipeId, variantId]);

  // Goes back to wherever the rating was opened from (recipe page, or the
  // recipe page underneath when coming from guided cooking).
  function close() {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Tabs');
  }

  async function handleSave() {
    if (rating < 1) {
      Alert.alert('Escolha uma nota', 'Toque nas estrelas para dar uma nota de 1 a 5.');
      return;
    }
    const minutes = parseInt(timeSpent, 10);
    setSaving(true);
    try {
      const input = {
        stars: rating,
        perceivedDifficulty: difficulty,
        timeSpentMin: minutes > 0 ? minutes : null,
        comment: comment.trim(),
        measureFeedback,
      };
      if (variantId) {
        await saveVariantRating(recipeId, variantId, input);
      } else {
        await saveRating(recipeId, input);
      }
      // US-048 — best-effort: attach the optional preparation note/photo to
      // the CookHistoryEntry created when the cooking session finished. A
      // failure here shouldn't block the rating (already saved above) or
      // keep the user stuck on this screen.
      if (historyEntryId && (historyNote.trim() || historyPhotoUrl || hadLeftovers)) {
        try {
          await patchCookHistoryEntry(historyEntryId, {
            note: historyNote.trim() || undefined,
            photoUrl: historyPhotoUrl,
            hadLeftovers: hadLeftovers || undefined,
          });
        } catch {
          // Rating already saved — not worth blocking/alerting over this extra step.
        }
      }
      close();
    } catch (err) {
      Alert.alert('Erro ao salvar a avaliação', err instanceof Error ? err.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  async function pickHistoryPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permissão necessária', 'Precisamos de acesso às suas fotos para anexar a imagem do preparo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [4, 3],
    });
    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    setPhotoUploading(true);
    try {
      const url = await uploadImage({ uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName });
      setHistoryPhotoUrl(url);
    } catch (err) {
      Alert.alert('Erro ao enviar a foto', err instanceof Error ? err.message : 'Tente novamente.');
    } finally {
      setPhotoUploading(false);
    }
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

  if (error || !recipe) {
    return (
      <Screen>
        <View style={styles.header}>
          <Pressable onPress={close} hitSlop={10}>
            <Feather name="x" size={22} color={colors.ink} />
          </Pressable>
        </View>
        <View style={styles.centerFill}>
          <Text style={styles.errorText}>{error ?? 'Receita não encontrada.'}</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={close} hitSlop={10}>
          <Feather name="x" size={22} color={colors.ink} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={typography.screenTitle}>{isUpdate ? 'Sua avaliação' : 'Como ficou?'}</Text>
        {isUpdate && (
          <Text style={styles.updateHint}>Você já avaliou esta receita — altere o que quiser e salve.</Text>
        )}

        <View style={styles.recipeRow}>
          <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} coverBucket={recipe.coverBucket} rounded style={styles.thumb} />
          <Text style={styles.recipeTitle}>{recipe.title}</Text>
        </View>

        <View style={styles.starsRow}>
          {[1, 2, 3, 4, 5].map((value) => (
            <Pressable key={value} onPress={() => setRating(value)} hitSlop={6}>
              <Ionicons
                name={value <= rating ? 'star' : 'star-outline'}
                size={30}
                color={colors.ink}
              />
            </Pressable>
          ))}
        </View>

        <Text style={styles.fieldLabel}>DIFICULDADE PERCEBIDA</Text>
        <View style={styles.segmented}>
          {DIFFICULTY_OPTIONS.map((option) => {
            const active = difficulty === option;
            return (
              <Pressable
                key={option}
                onPress={() => setDifficulty(option)}
                style={[styles.segment, active && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, styles.fieldSpacing]}>AS QUANTIDADES DA RECEITA ESTAVAM CORRETAS?</Text>
        <Text style={styles.measureFeedbackHint}>Opcional — ajuda a ajustar as porções para outros cozinheiros.</Text>
        <View style={styles.segmented}>
          {MEASURE_FEEDBACK_OPTIONS.map((option) => {
            const active = measureFeedback === option.value;
            return (
              <Pressable
                key={option.value}
                // Tapping the already-selected choice again clears it, so
                // leaving the question unanswered stays reachable (AC2).
                onPress={() => setMeasureFeedback(active ? undefined : option.value)}
                style={[styles.segment, active && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, styles.fieldSpacing]}>TEMPO REAL GASTO</Text>
        <View style={styles.timeBox}>
          <TextInput
            value={timeSpent}
            onChangeText={(value) => setTimeSpent(value.replace(/\D/g, '').slice(0, 4))}
            placeholder={`${recipe.durationMin} minutos`}
            placeholderTextColor={colors.textTertiary}
            keyboardType="number-pad"
            style={styles.timeInput}
          />
          <Text style={styles.timeHint}>(receita indicava {recipe.durationMin} min)</Text>
        </View>

        <Text style={[styles.fieldLabel, styles.fieldSpacing]}>COMENTÁRIO</Text>
        <TextInput
          value={comment}
          onChangeText={setComment}
          placeholder="Ficou salgado demais — reduzir sal na próxima vez."
          placeholderTextColor={colors.textTertiary}
          multiline
          style={styles.commentInput}
        />

        {!!historyEntryId && (
          <>
            {/* US-048 — optional, attached to this preparation's history entry
                (not the rating's own `comment` above) so it shows up later on
                "Histórico de receitas preparadas". */}
            <Text style={[styles.fieldLabel, styles.fieldSpacing]}>ANOTAÇÃO DO PREPARO (OPCIONAL)</Text>
            <TextInput
              value={historyNote}
              onChangeText={setHistoryNote}
              placeholder="Alguma observação sobre esse preparo específico?"
              placeholderTextColor={colors.textTertiary}
              multiline
              style={styles.commentInput}
            />

            <Pressable style={styles.photoPicker} onPress={pickHistoryPhoto} disabled={photoUploading}>
              {historyPhotoUrl ? (
                <Image source={{ uri: resolveImageUrl(historyPhotoUrl) }} style={styles.photoPreview} />
              ) : (
                <View style={styles.photoPickerEmpty}>
                  {photoUploading ? (
                    <ActivityIndicator color={colors.ink} />
                  ) : (
                    <>
                      <Feather name="camera" size={18} color={colors.ink} />
                      <Text style={styles.photoPickerText}>Adicionar foto (opcional)</Text>
                    </>
                  )}
                </View>
              )}
            </Pressable>
            {!!historyPhotoUrl && (
              <Pressable onPress={() => setHistoryPhotoUrl(null)} hitSlop={8}>
                <Text style={styles.removePhotoText}>Remover foto</Text>
              </Pressable>
            )}

            {/* US-006 — feeds leftover-reuse suggestions on CookHistoryScreen. */}
            <Pressable style={styles.leftoversRow} onPress={() => setHadLeftovers((prev) => !prev)}>
              <Ionicons
                name={hadLeftovers ? 'checkbox' : 'square-outline'}
                size={20}
                color={hadLeftovers ? colors.success : colors.textTertiary}
              />
              <Text style={styles.leftoversLabel}>Sobrou comida?</Text>
            </Pressable>
          </>
        )}

        <Button
          label={isUpdate ? 'Atualizar avaliação' : 'Salvar avaliação'}
          style={styles.save}
          onPress={handleSave}
          loading={saving}
          disabled={saving}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.l, paddingVertical: spacing.m },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.l },
  errorText: { fontSize: 15, color: colors.textSecondary, textAlign: 'center' },
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  recipeRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.l },
  thumb: { width: 56, height: 56, borderRadius: radii.s, marginRight: spacing.m },
  recipeTitle: { flex: 1, fontSize: 18, fontFamily: typography.cardTitleSmall.fontFamily, color: colors.ink },
  updateHint: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.s },
  starsRow: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.xl },
  fieldLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginTop: spacing.xl,
    marginBottom: spacing.s,
  },
  fieldSpacing: {},
  measureFeedbackHint: { fontSize: 12, color: colors.textSecondary, marginTop: -spacing.xs, marginBottom: spacing.s },
  segmented: { flexDirection: 'row', gap: spacing.s },
  segment: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingVertical: spacing.m,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: colors.black, borderColor: colors.black },
  segmentText: { fontSize: 13, color: colors.ink },
  segmentTextActive: { color: colors.white },
  timeBox: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    padding: spacing.l,
  },
  timeInput: { fontSize: 20, fontWeight: '700', color: colors.ink },
  timeHint: { fontSize: 13, color: colors.textSecondary, marginTop: spacing.xs },
  commentInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    padding: spacing.l,
    minHeight: 90,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  save: { marginTop: spacing.xl },
  photoPicker: {
    marginTop: spacing.m,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    overflow: 'hidden',
  },
  photoPickerEmpty: {
    minHeight: 90,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  photoPickerText: { fontSize: 13, color: colors.ink },
  photoPreview: { width: '100%', height: 160 },
  removePhotoText: { fontSize: 12, color: colors.danger, marginTop: spacing.s },
  leftoversRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.m },
  leftoversLabel: { fontSize: 14, color: colors.ink },
});
