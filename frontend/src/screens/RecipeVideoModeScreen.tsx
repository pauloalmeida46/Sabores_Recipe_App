import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getRecipe, RecipeDetail } from '../api/recipes';
import { StepIllustration } from '../components';

/**
 * ============================================================================
 * US-040 (RF70-71) — "gerar vídeo curto a partir da receita".
 *
 * HONESTY NOTE: this project has NO video encoding/export library — no
 * ffmpeg, no server-side or client-side video composition capability — and
 * adding one is out of scope for this task. NOTHING here produces an actual
 * video FILE, and there is deliberately no fake "save"/"share video" button
 * (that would misrepresent what the app can do). What this screen DOES do,
 * honestly: a real, working in-app "watch/listen to the recipe like a
 * video" experience — it auto-advances through the recipe's steps as
 * full-screen text cards (reusing the US-033 icon illustrations when the
 * recipe has no photo) while narrating each step aloud with expo-speech
 * (reusing the US-030 TTS setup). The only sharing offered is a plain-text
 * recap via React Native's built-in Share API — genuinely real and free —
 * explicitly labeled "compartilhar receita em texto", never "vídeo".
 * ============================================================================
 */

// Default time each step card stays on screen before auto-advancing.
const DEFAULT_STEP_DELAY_MS = 5000;
// Steps carrying a real timerSec (e.g. "deixe fervendo por 15 min") get a
// slightly longer card so the pacing nods to the actual step, but capped
// well below the real duration — this is a quick narrated walkthrough meant
// to be watched end-to-end in a couple of minutes, not a literal real-time
// simulation of the whole cook.
const MAX_TIMED_STEP_DELAY_MS = 10000;

export function RecipeVideoModeScreen({ navigation, route }: RootScreenProps<'RecipeVideoMode'>) {
  const recipeId = route.params.recipeId;
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getRecipe(recipeId)
      .then((data) => {
        setRecipe(data);
        setStepIndex(0);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar a receita.');
      })
      .finally(() => setLoading(false));
  }, [recipeId]);

  const steps = recipe?.steps ?? [];
  const step = steps[stepIndex];
  const isLastStep = steps.length > 0 && stepIndex === steps.length - 1;

  // Narrate the current card (reuses the US-030 TTS setup).
  useEffect(() => {
    if (!step) return;
    Speech.stop();
    Speech.speak(step.text, { language: 'pt-BR' });
    return () => {
      Speech.stop();
    };
  }, [step?.id]);

  // Auto-advance while playing — if the user pauses or reaches the last step
  // the chain stops; stepping away from this screen also stops it (cleanup).
  useEffect(() => {
    if (!step || !playing || isLastStep) return;
    const delay = step.timerSec ? Math.min(step.timerSec * 1000, MAX_TIMED_STEP_DELAY_MS) : DEFAULT_STEP_DELAY_MS;
    timeoutRef.current = setTimeout(() => {
      setStepIndex((i) => Math.min(steps.length - 1, i + 1));
    }, delay);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [step?.id, playing, isLastStep, steps.length]);

  useEffect(() => {
    return () => {
      Speech.stop();
    };
  }, []);

  function handleShareTextRecap() {
    if (!recipe) return;
    const recap = [
      recipe.title,
      '',
      'Ingredientes:',
      ...recipe.ingredients.map((i) => `- ${i.quantity} ${i.unit} ${i.name}`),
      '',
      'Modo de preparo:',
      ...recipe.steps.map((s, idx) => `${idx + 1}. ${s.text}`),
    ].join('\n');
    Share.share({ message: recap, title: recipe.title }).catch(() => {
      // Best-effort — sharing failing isn't critical path.
    });
  }

  if (loading) {
    return (
      <SafeAreaView style={[styles.root, styles.centerFill]} edges={['top', 'bottom']}>
        <ActivityIndicator color={colors.kitchenText} />
      </SafeAreaView>
    );
  }

  if (error || !recipe || !step) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
            <Feather name="x" size={22} color={colors.kitchenText} />
          </Pressable>
        </View>
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error ?? 'Esta receita não tem passos cadastrados.'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Feather name="x" size={22} color={colors.kitchenText} />
        </Pressable>
        <Text style={styles.stepCounter}>
          PASSO {stepIndex + 1} DE {steps.length}
        </Text>
        <View style={{ width: 22 }} />
      </View>

      <Text style={styles.disclaimer}>
        Modo vídeo narrado — apresentação dos passos com narração dentro do app. Não gera nem exporta um
        arquivo de vídeo real.
      </Text>

      <View style={styles.center}>
        {!recipe.imageUrl && <StepIllustration stepText={step.text} dark style={styles.illustration} />}
        <Text style={styles.cardText}>{step.text}</Text>
      </View>

      <View style={styles.controlsRow}>
        <Pressable
          onPress={() => setStepIndex((i) => Math.max(0, i - 1))}
          disabled={stepIndex === 0}
          style={[styles.controlButton, stepIndex === 0 && styles.controlDisabled]}
        >
          <Feather name="skip-back" size={20} color={colors.kitchenText} />
        </Pressable>
        <Pressable onPress={() => setPlaying((p) => !p)} style={styles.playButton}>
          <Feather name={playing ? 'pause' : 'play'} size={24} color={colors.kitchenBg} />
        </Pressable>
        <Pressable
          onPress={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
          disabled={isLastStep}
          style={[styles.controlButton, isLastStep && styles.controlDisabled]}
        >
          <Feather name="skip-forward" size={20} color={colors.kitchenText} />
        </Pressable>
      </View>

      <Pressable onPress={handleShareTextRecap} style={styles.shareTextButton}>
        <Feather name="share-2" size={14} color={colors.kitchenText} />
        <Text style={styles.shareTextLabel}>Compartilhar receita em texto</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.kitchenBg, paddingHorizontal: spacing.l },
  centerFill: { alignItems: 'center', justifyContent: 'center' },
  errorBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.l },
  errorText: { color: colors.kitchenTextSoft, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.m,
  },
  stepCounter: { fontSize: 12, letterSpacing: 1.4, color: colors.kitchenTextSoft, fontWeight: '600' },
  disclaimer: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.kitchenTextSoft,
    textAlign: 'center',
    marginTop: spacing.s,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  illustration: { marginBottom: spacing.xl, width: '100%' },
  cardText: {
    fontFamily: typography.cardTitle.fontFamily,
    fontSize: 24,
    lineHeight: 32,
    color: colors.kitchenText,
    textAlign: 'center',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    paddingBottom: spacing.l,
  },
  controlButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(245,242,233,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlDisabled: { opacity: 0.3 },
  playButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.kitchenText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareTextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: spacing.l,
  },
  shareTextLabel: { color: colors.kitchenText, fontSize: 13, fontWeight: '600' },
});
