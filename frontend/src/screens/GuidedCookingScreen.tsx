import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { ackSafetyTip, completeStep, getCookingSession, trackUse, RecipeDetailStep } from '../api/recipes';
import { applyTimerAction, createTimer, getTimers, TimerWithRemaining } from '../api/timers';
import { resolveImageUrl } from '../api/config';
import { StepIllustration } from '../components';

function formatTime(totalSeconds: number) {
  const clamped = Math.max(0, totalSeconds);
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * US-032 (RF58) "cozinha suja" mode — a REAL, deterministic reordering, done
 * entirely client-side (no backend change): steps sharing a `stationLabel`
 * are grouped together at the position of that station's FIRST appearance,
 * via a stable sort (ties broken by original index), so minimizing utensil
 * swapping never disturbs the relative order of steps within the same
 * station or of station-less steps relative to each other/to the groups
 * around them.
 *
 * HONESTY CAVEAT (same spirit as scaling.service.ts's equipment-capacity
 * comment): this is a real, working simplification, not a formally verified
 * reordering. It assumes steps sharing a station have no ordering
 * dependency on each other — the data model has no explicit step-dependency
 * graph beyond plain sequential `order`, so that assumption is never
 * checked. For most recipes grouping "all the chopping-board work" or "all
 * the stovetop work" together is safe and genuinely reduces utensil
 * swapping, but a recipe with a hidden same-station dependency (e.g. step 2
 * must finish before step 5 even though both are "no station") could in
 * principle be reordered in a way that changes the outcome. Turning the mode
 * off always restores the exact original order (this function never mutates
 * `steps`, it only returns a new derived array), so nothing is lost.
 */
function reorderForMessyKitchen(steps: RecipeDetailStep[]): RecipeDetailStep[] {
  const firstIndexByStation = new Map<string, number>();
  steps.forEach((step, index) => {
    if (step.stationLabel && !firstIndexByStation.has(step.stationLabel)) {
      firstIndexByStation.set(step.stationLabel, index);
    }
  });
  return steps
    .map((step, index) => ({
      step,
      index,
      // A station-less step keys on its OWN index, so it never clusters with
      // any other station-less step — it only ever moves relative to where
      // station groups land, never relative to other station-less steps.
      sortKey: step.stationLabel ? firstIndexByStation.get(step.stationLabel)! : index,
    }))
    .sort((a, b) => a.sortKey - b.sortKey || a.index - b.index)
    .map((entry) => entry.step);
}

export function GuidedCookingScreen({ navigation, route }: RootScreenProps<'GuidedCooking'>) {
  const recipeId = route.params.recipeId;
  // US-055 — when set, this session uses the selected variant's stepOverrides on top of the base steps.
  const variantId = route.params.variantId;

  const [title, setTitle] = useState<string>('');
  const [recipeImageUrl, setRecipeImageUrl] = useState<string | null>(null);
  const [steps, setSteps] = useState<RecipeDetailStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [audioMode, setAudioMode] = useState(false);
  const [messyKitchen, setMessyKitchen] = useState(false);
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);

  // US-031 — steps whose safety-tip banner the user dismissed (with or
  // without confirming) in THIS session, so it doesn't keep reappearing.
  const [dismissedTipStepIds, setDismissedTipStepIds] = useState<Set<string>>(new Set());
  const [ackingTip, setAckingTip] = useState(false);

  const [timers, setTimers] = useState<TimerWithRemaining[]>([]);
  // stepId -> id of the timer started for that step in THIS cooking session.
  // The center circle only ever shows that timer (GET /api/timers also returns
  // leftovers from earlier sessions), and revisiting a step (e.g. via "Etapa
  // anterior") never spawns a duplicate. A key with an empty id means the
  // timer is being created.
  const sessionTimerIds = useRef<Map<string, string>>(new Map());

  // US-032 — the list actually displayed/navigated; original `steps` is
  // never mutated, so switching the toggle off always restores it exactly.
  const displaySteps = useMemo(
    () => (messyKitchen ? reorderForMessyKitchen(steps) : steps),
    [steps, messyKitchen]
  );

  const step = displaySteps[stepIndex];
  const totalSteps = displaySteps.length;
  const isLastStep = totalSteps > 0 && stepIndex === totalSteps - 1;
  const progress = totalSteps > 0 ? (stepIndex + 1) / totalSteps : 0;

  const currentTimerId = step ? sessionTimerIds.current.get(step.id) : undefined;
  const currentTimer = currentTimerId ? timers.find((t) => t.id === currentTimerId) : undefined;

  useEffect(() => {
    setLoading(true);
    setError(null);
    getCookingSession(recipeId, variantId)
      .then(async (session) => {
        // Cancel timers left running by an earlier session of this recipe, so
        // only this session's timers exist while cooking.
        try {
          const { timers: existing } = await getTimers();
          await Promise.all(
            existing
              .filter((t) => t.recipeId === recipeId && (t.status === 'running' || t.status === 'paused'))
              .map((t) => applyTimerAction(t.id, 'cancel').catch(() => undefined))
          );
        } catch {
          // Best-effort cleanup — cooking still works without it.
        }
        setTitle(session.title);
        setRecipeImageUrl(session.imageUrl ?? null);
        setSteps(session.steps);
        setStepIndex(0);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o modo de preparo guiado.');
      })
      .finally(() => setLoading(false));
  }, [recipeId, variantId]);

  const pollTimers = useCallback(() => {
    getTimers()
      .then((result) => setTimers(result.timers))
      .catch(() => {
        // Transient poll failures just skip a refresh — the next poll retries.
      });
  }, []);

  // Poll GET /api/timers every 1s while this screen is focused, so ALL
  // displayed countdowns stay driven by the server's authoritative
  // `remainingSec` rather than hand-rolled client-side countdown math.
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      pollTimers();
      if (!interval) interval = setInterval(pollTimers, 1000);
    };
    const stop = () => {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };
    if (navigation.isFocused()) start();
    const unsubFocus = navigation.addListener('focus', start);
    const unsubBlur = navigation.addListener('blur', stop);
    return () => {
      stop();
      unsubFocus();
      unsubBlur();
    };
  }, [navigation, pollTimers]);

  // Leaving the screen stops this session's timers — they belong to it.
  useEffect(() => {
    const ids = sessionTimerIds.current;
    return () => {
      for (const id of ids.values()) {
        if (id) applyTimerAction(id, 'cancel').catch(() => undefined);
      }
    };
  }, []);

  // Auto-start a timer the first time the user reaches a step that has one.
  useEffect(() => {
    if (!step || !step.timerSec) return;
    if (sessionTimerIds.current.has(step.id)) return;
    sessionTimerIds.current.set(step.id, '');
    createTimer({
      recipeId,
      stepId: step.id,
      label: step.stationLabel || `Etapa ${stepIndex + 1}`,
      durationSec: step.timerSec,
    })
      .then((timer) => {
        sessionTimerIds.current.set(step.id, timer.id);
        setTimers((prev) => [...prev.filter((t) => t.id !== timer.id), timer]);
      })
      .catch(() => {
        // Allow a retry on a later visit if creation failed.
        sessionTimerIds.current.delete(step.id);
      });
  }, [step, stepIndex, recipeId]);

  // US-030 (RF53-55, AC1/AC2) — narrate the current step aloud when audio
  // mode is on: fires once immediately when audio mode is turned on (for the
  // step showing at that moment) and again every time the displayed step
  // changes while it stays on. The cleanup stops any in-flight speech on
  // unmount OR before the next step/mode change starts a new utterance, so
  // sentences never overlap.
  useEffect(() => {
    if (!audioMode || !step) return;
    // AC3 guard: don't START narrating a step that already has its timer
    // actively counting down (e.g. revisiting it). The effect below handles
    // interrupting narration the moment a timer TRANSITIONS to running.
    if (currentTimer?.status === 'running') return;
    Speech.speak(step.text, { language: 'pt-BR' });
    return () => {
      Speech.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.id, audioMode]);

  // US-030 AC3 — the instant a timer starts running, narration is cut off
  // immediately and no new narration starts while it keeps running. We don't
  // replay the interrupted sentence; narration simply resumes normally on
  // the next step change, per spec.
  useEffect(() => {
    if (audioMode && currentTimer?.status === 'running') {
      Speech.stop();
    }
  }, [audioMode, currentTimer?.status]);

  // Belt-and-suspenders: stop any narration if the screen unmounts mid-sentence.
  useEffect(() => {
    return () => {
      Speech.stop();
    };
  }, []);

  function toggleTimer(timer: TimerWithRemaining) {
    const action = timer.status === 'running' ? 'pause' : timer.status === 'paused' ? 'resume' : null;
    if (!action) return;
    applyTimerAction(timer.id, action)
      .then((updated) => {
        setTimers((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      })
      .catch(() => {
        // Leave the timer's displayed state as-is; the next poll will resync it.
      });
  }

  function goToPreviousStep() {
    setStepIndex((i) => Math.max(0, i - 1));
  }

  function handleComplete() {
    if (!step) return;
    if (isLastStep) {
      trackUse(recipeId).catch(() => {
        // Nice-to-have side effect, not critical path.
      });
      // US-048 — unlike the per-step case below, this call isn't fully
      // fire-and-forget: completing the LAST step creates a CookHistoryEntry
      // server-side, and its id needs to reach RateRecipeScreen so the
      // optional note/photo the user adds there PATCHes that same entry.
      completeStep(recipeId, step.id)
        .then((result) => {
          navigation.replace('RateRecipe', { recipeId, historyEntryId: result.historyEntryId });
        })
        .catch(() => {
          // History recording is a nice-to-have on top of rating — still let
          // the user rate even if this call failed.
          navigation.replace('RateRecipe', { recipeId });
        });
    } else {
      completeStep(recipeId, step.id).catch(() => {
        // Fire-and-forget — we already have the next step locally.
      });
      setStepIndex((i) => i + 1);
    }
  }

  // US-030 — "comandos por voz (simulação)": these are plain taps that call
  // the SAME handlers as the on-screen buttons, just reached through a modal
  // labeled as a simulated voice command. See utils/voiceIntent.ts for this
  // codebase's precedent on being explicit that there's no real microphone/
  // speech-recognition here.
  function handleVoiceCommand(command: 'next' | 'previous' | 'repeat') {
    setVoiceModalVisible(false);
    if (command === 'next') {
      handleComplete();
    } else if (command === 'previous') {
      goToPreviousStep();
    } else if (command === 'repeat' && step) {
      Speech.stop();
      Speech.speak(step.text, { language: 'pt-BR' });
    }
  }

  function handleToggleMessyKitchen() {
    setMessyKitchen((prev) => {
      const next = !prev;
      // Re-point stepIndex at the SAME step (by id), not the same numeric
      // index, so toggling mid-session doesn't jump to a different step.
      const currentId = displaySteps[stepIndex]?.id;
      if (currentId) {
        const nextDisplaySteps = next ? reorderForMessyKitchen(steps) : steps;
        const idx = nextDisplaySteps.findIndex((s) => s.id === currentId);
        if (idx !== -1) setStepIndex(idx);
      }
      return next;
    });
  }

  function handleConfirmSafetyTip() {
    if (!step?.safetyTip) return;
    const tipId = step.safetyTip.id;
    setAckingTip(true);
    ackSafetyTip(recipeId, step.id, tipId)
      .catch(() => {
        // Best-effort — the banner still dismisses locally even if the log call fails.
      })
      .finally(() => {
        setAckingTip(false);
        setDismissedTipStepIds((prev) => new Set(prev).add(step.id));
      });
  }

  function handleDismissSafetyTip() {
    if (!step) return;
    setDismissedTipStepIds((prev) => new Set(prev).add(step.id));
  }

  if (loading) {
    return (
      <SafeAreaView style={[styles.root, styles.centerFill]} edges={['top', 'bottom']}>
        <ActivityIndicator color={colors.kitchenText} />
      </SafeAreaView>
    );
  }

  if (error || !step) {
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

  const showSafetyBanner = !!step.safetyTip && !dismissedTipStepIds.has(step.id);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Feather name="x" size={22} color={colors.kitchenText} />
        </Pressable>
        <Text style={styles.stepCounter}>
          PASSO {stepIndex + 1} DE {totalSteps}
        </Text>
        <Feather name="more-horizontal" size={22} color={colors.kitchenText} />
      </View>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.toggleRow}>
          <Pressable
            onPress={() => setAudioMode((v) => !v)}
            style={[styles.toggle, audioMode && styles.toggleActive]}
          >
            <Feather name="mic" size={14} color={audioMode ? colors.kitchenBg : colors.kitchenText} />
            <Text style={[styles.toggleLabel, audioMode && styles.toggleLabelActive]}>Modo áudio</Text>
          </Pressable>
          <Pressable
            onPress={handleToggleMessyKitchen}
            style={[styles.toggle, messyKitchen && styles.toggleActive]}
          >
            <Feather name="menu" size={14} color={messyKitchen ? colors.kitchenBg : colors.kitchenText} />
            <Text style={[styles.toggleLabel, messyKitchen && styles.toggleLabelActive]}>
              Cozinha suja
            </Text>
          </Pressable>
        </View>

        {audioMode && (
          <Pressable style={styles.voiceCommandButton} onPress={() => setVoiceModalVisible(true)}>
            <Feather name="mic" size={13} color={colors.kitchenTextSoft} />
            <Text style={styles.voiceCommandButtonText}>Comandos por voz (simulação)</Text>
          </Pressable>
        )}

        {showSafetyBanner && (
          <View style={styles.safetyBanner}>
            <Feather name="alert-triangle" size={18} color={colors.kitchenText} />
            <Text style={styles.safetyBannerText}>{step.safetyTip!.text}</Text>
            <View style={styles.safetyBannerActions}>
              <Pressable onPress={handleDismissSafetyTip} hitSlop={8} style={styles.safetyBannerDismiss}>
                <Feather name="x" size={16} color={colors.kitchenTextSoft} />
              </Pressable>
              <Pressable
                onPress={handleConfirmSafetyTip}
                disabled={ackingTip}
                style={styles.safetyBannerConfirm}
              >
                <Text style={styles.safetyBannerConfirmText}>{ackingTip ? '...' : 'Confirmar'}</Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={styles.center}>
          <View style={styles.recipePill}>
            <Text style={styles.recipePillText} numberOfLines={1}>
              {title.split(' com ')[0]}
            </Text>
          </View>

          {/* `step.imageUrl` is a manually-set STATIC example photo (never AI-generated) —
              only set on a handful of steps to demonstrate what a real generated image would
              look like there; falls back to the honest icon placeholder otherwise. Always
              rendered at the same fixed STEP_PHOTO_SIZE box (see styles.stepPhoto) regardless
              of the source image's own dimensions — `resizeMode="cover"` crops to fit without
              distorting, so every step photo reads at one consistent, predictable size. */}
          {step.imageUrl ? (
            <Image
              source={{ uri: resolveImageUrl(step.imageUrl) }}
              style={[styles.illustration, styles.stepPhoto]}
              resizeMode="cover"
            />
          ) : (
            !recipeImageUrl && <StepIllustration stepText={step.text} dark style={styles.illustration} />
          )}

          <Text style={styles.instruction}>{step.text}</Text>
          {/* US-055 — note from the selected variant's stepOverrides, if any. */}
          {!!step.variantNote && <Text style={styles.variantNote}>{step.variantNote}</Text>}

          {step.timerSec ? (
            <Pressable
              style={styles.timerCircle}
              onPress={() => currentTimer && toggleTimer(currentTimer)}
            >
              <Text style={styles.timerValue}>
                {formatTime(currentTimer ? currentTimer.remainingSec : step.timerSec)}
              </Text>
              {currentTimer?.status === 'paused' && <Text style={styles.timerPaused}>PAUSADO — toque para retomar</Text>}
            </Pressable>
          ) : (
            <View style={styles.noTimer}>
              <Feather name="check-circle" size={32} color={colors.kitchenTextSoft} />
            </View>
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={goToPreviousStep}
          disabled={stepIndex === 0}
          style={[styles.footerButton, styles.footerButtonGhost, stepIndex === 0 && styles.footerDisabled]}
        >
          <Text style={styles.footerGhostText}>Etapa anterior</Text>
        </Pressable>
        <Pressable onPress={handleComplete} style={[styles.footerButton, styles.footerButtonSolid]}>
          <Text style={styles.footerSolidText}>{isLastStep ? 'Concluir receita' : 'Concluir etapa'}</Text>
        </Pressable>
      </View>

      <Modal
        visible={voiceModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setVoiceModalVisible(false)}
      >
        <Pressable style={styles.voiceModalBackdrop} onPress={() => setVoiceModalVisible(false)} />
        <View style={styles.voiceModalCard}>
          <Text style={styles.voiceModalTitle}>Comandos por voz</Text>
          <Text style={styles.voiceModalCaption}>
            Sem microfone real nesta versão — toque para simular o comando.
          </Text>
          <Pressable style={styles.voiceOption} onPress={() => handleVoiceCommand('next')}>
            <Text style={styles.voiceOptionText}>🎤 Próxima etapa</Text>
          </Pressable>
          <Pressable style={styles.voiceOption} onPress={() => handleVoiceCommand('previous')}>
            <Text style={styles.voiceOptionText}>🎤 Etapa anterior</Text>
          </Pressable>
          <Pressable style={styles.voiceOption} onPress={() => handleVoiceCommand('repeat')}>
            <Text style={styles.voiceOptionText}>🎤 Repetir</Text>
          </Pressable>
          <Pressable style={styles.voiceModalCancel} onPress={() => setVoiceModalVisible(false)}>
            <Text style={styles.voiceModalCancelText}>Cancelar</Text>
          </Pressable>
        </View>
      </Modal>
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
  progressTrack: {
    height: 2,
    backgroundColor: 'rgba(245,242,233,0.15)',
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressFill: { height: 2, backgroundColor: colors.kitchenText },
  toggleRow: { flexDirection: 'row', gap: spacing.m, marginTop: spacing.xl },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(245,242,233,0.25)',
    borderRadius: radii.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
  },
  toggleActive: { backgroundColor: colors.kitchenText },
  toggleLabel: { fontSize: 13, color: colors.kitchenText },
  toggleLabelActive: { color: colors.kitchenBg, fontWeight: '600' },
  voiceCommandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: spacing.m,
  },
  voiceCommandButtonText: { fontSize: 12, color: colors.kitchenTextSoft, textDecorationLine: 'underline' },
  safetyBanner: {
    marginTop: spacing.l,
    borderRadius: radii.m,
    borderWidth: 1,
    borderColor: 'rgba(245,242,233,0.3)',
    backgroundColor: 'rgba(245,242,233,0.08)',
    padding: spacing.m,
  },
  safetyBannerText: { color: colors.kitchenText, fontSize: 13, lineHeight: 19, marginTop: spacing.s },
  safetyBannerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.m,
    marginTop: spacing.m,
  },
  safetyBannerDismiss: { padding: spacing.xs },
  safetyBannerConfirm: {
    backgroundColor: colors.kitchenText,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.s,
  },
  safetyBannerConfirmText: { color: colors.kitchenBg, fontSize: 13, fontWeight: '600' },
  // The whole toggleRow→footer-adjacent content used to live directly in a
  // `flex: 1, justifyContent: 'center'` View with NO scroll container — fine
  // as long as everything fit on screen, but a real step photo (a fixed,
  // non-trivial height) could push total content past the screen's height,
  // and with no ScrollView that overflow doesn't scroll, it just visually
  // spills over the toggle row above and the footer buttons below (a real
  // bug a tester hit). `scroll`/`scrollContent` fix that generally — any
  // step's content, long text included, now scrolls instead of overlapping.
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingBottom: spacing.l },
  center: { alignItems: 'center' },
  recipePill: {
    borderWidth: 1,
    borderColor: 'rgba(245,242,233,0.3)',
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.s,
    marginBottom: spacing.xl,
  },
  recipePillText: { fontSize: 13, color: colors.kitchenTextSoft },
  illustration: { marginBottom: spacing.xl, width: '100%' },
  stepPhoto: { height: 220, borderRadius: radii.m },
  variantNote: {
    fontSize: 13,
    color: colors.kitchenTextSoft,
    textAlign: 'center',
    marginTop: -spacing.xl,
    marginBottom: spacing.xl,
  },
  instruction: {
    fontFamily: typography.cardTitle.fontFamily,
    fontSize: 26,
    lineHeight: 34,
    color: colors.kitchenText,
    textAlign: 'center',
    marginBottom: spacing.xxxl,
  },
  timerCircle: {
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: 'rgba(245,242,233,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerValue: { fontSize: 48, fontWeight: '300', color: colors.kitchenText },
  timerPaused: { fontSize: 10, letterSpacing: 1, color: colors.kitchenTextSoft, marginTop: spacing.s },
  noTimer: { paddingVertical: spacing.xl },
  footer: { flexDirection: 'row', gap: spacing.m, paddingBottom: spacing.l },
  footerButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: radii.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerButtonGhost: { borderWidth: 1, borderColor: 'rgba(245,242,233,0.3)' },
  footerButtonSolid: { backgroundColor: colors.kitchenText },
  footerDisabled: { opacity: 0.35 },
  footerGhostText: { color: colors.kitchenText, fontSize: 15, fontWeight: '600' },
  footerSolidText: { color: colors.kitchenBg, fontSize: 15, fontWeight: '600' },
  voiceModalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  voiceModalCard: {
    position: 'absolute',
    left: spacing.l,
    right: spacing.l,
    top: '30%',
    backgroundColor: colors.kitchenSurface,
    borderRadius: radii.m,
    padding: spacing.l,
  },
  voiceModalTitle: { color: colors.kitchenText, fontSize: 17, fontWeight: '700' },
  voiceModalCaption: { color: colors.kitchenTextSoft, fontSize: 12, marginTop: spacing.xs, marginBottom: spacing.l },
  voiceOption: {
    borderWidth: 1,
    borderColor: 'rgba(245,242,233,0.25)',
    borderRadius: radii.s,
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    marginBottom: spacing.s,
  },
  voiceOptionText: { color: colors.kitchenText, fontSize: 15 },
  voiceModalCancel: { alignItems: 'center', paddingVertical: spacing.m, marginTop: spacing.xs },
  voiceModalCancelText: { color: colors.kitchenTextSoft, fontSize: 13 },
});
