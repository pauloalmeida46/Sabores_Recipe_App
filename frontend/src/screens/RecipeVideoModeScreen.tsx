import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getRecipe, getRecipeVideoUrl, RecipeDetail } from '../api/recipes';
import { StepIllustration } from '../components';

/**
 * ============================================================================
 * US-040 (RF70-71) — "gerar vídeo curto a partir da receita".
 *
 * HONESTY NOTE: there IS now a real generated .mp4 (see the backend's
 * video.service.ts) — a silent slideshow of one card per step, captioned
 * with the instruction text, NOT a narrated video: this project still has no
 * server-side text-to-speech, so audio narration only happens live, in-app,
 * via expo-speech (below) — it's never baked into the downloaded file.
 * "Baixar/compartilhar vídeo" below downloads that real file and hands it to
 * the OS share sheet; the in-app auto-advancing/narrated walkthrough is a
 * separate, additional experience, not a stand-in for the file anymore.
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
  const [downloadingVideo, setDownloadingVideo] = useState(false);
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

  // Video generation (ffmpeg, server-side) can take noticeably longer than a
  // normal API call for a long recipe — there's no fixed client-side timeout
  // here (expo-file-system's downloadFileAsync doesn't expose one), so this
  // just shows a spinner + label for however long it genuinely takes instead
  // of guessing a cutoff.
  async function handleDownloadVideo() {
    if (!recipe || downloadingVideo) return;
    setDownloadingVideo(true);
    try {
      const destination = new File(new Directory(Paths.cache), `receita-${recipe.id}.mp4`);
      const downloaded = await File.downloadFileAsync(getRecipeVideoUrl(recipe.id), destination, {
        idempotent: true,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri, { mimeType: 'video/mp4' });
      } else {
        Alert.alert('Vídeo baixado', `Salvo em: ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert(
        'Não foi possível gerar o vídeo',
        err instanceof Error ? err.message : 'Tente novamente em alguns instantes.'
      );
    } finally {
      setDownloadingVideo(false);
    }
  }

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
        Narração ao vivo, aqui no app. O vídeo baixável abaixo é um resumo em slides (sem narração), gerado de
        verdade a partir desta receita.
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

      <Pressable
        onPress={handleDownloadVideo}
        disabled={downloadingVideo}
        style={[styles.shareTextButton, downloadingVideo && styles.controlDisabled]}
      >
        {downloadingVideo ? (
          <ActivityIndicator size="small" color={colors.kitchenText} />
        ) : (
          <Feather name="download" size={14} color={colors.kitchenText} />
        )}
        <Text style={styles.shareTextLabel}>
          {downloadingVideo ? 'Gerando vídeo…' : 'Baixar/compartilhar vídeo'}
        </Text>
      </Pressable>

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
