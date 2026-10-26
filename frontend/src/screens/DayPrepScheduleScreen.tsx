import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, IconCircleButton } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getDaySchedule, PlanScheduleResult } from '../api/plan';

function formatTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * US-025 — merged, optimized cross-recipe prep schedule for one weekday.
 * Checking a step calls the backend again with the updated completed-ids
 * set (app/backend/src/modules/plan/plan-schedule.service.ts recomputes the
 * REMAINING schedule from clock 0 excluding completed steps), so a checked
 * step simply disappears from the list and the total estimate shrinks —
 * that's "atualizar conforme as etapas forem concluídas" (AC3).
 */
export function DayPrepScheduleScreen({ navigation, route }: RootScreenProps<'DayPrepSchedule'>) {
  const { weekday } = route.params;

  const [completedStepIds, setCompletedStepIds] = useState<string[]>([]);
  const [schedule, setSchedule] = useState<PlanScheduleResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getDaySchedule(weekday, completedStepIds)
      .then(setSchedule)
      .catch((err) => setError(err instanceof Error ? err.message : 'Não foi possível carregar o cronograma.'))
      .finally(() => setLoading(false));
  }, [weekday, completedStepIds]);

  function completeStep(stepId: string) {
    setCompletedStepIds((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]));
  }

  return (
    <Screen>
      <View style={styles.header}>
        <IconCircleButton onPress={() => navigation.goBack()}>
          <Feather name="chevron-left" size={20} color={colors.ink} />
        </IconCircleButton>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={typography.eyebrow}>{weekday}</Text>
        <Text style={[typography.screenTitle, styles.title]}>Cronograma otimizado</Text>
        <Text style={styles.subtitle}>
          Ordem sugerida para preparar todas as receitas do dia ao mesmo tempo, aproveitando os tempos de forno/espera
          de uma receita para adiantar os passos de outra.
        </Text>

        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        )}

        {!loading && !error && schedule && (
          <>
            <View style={styles.totalBox}>
              <Text style={styles.totalLabel}>TEMPO TOTAL ESTIMADO RESTANTE</Text>
              <Text style={styles.totalValue}>{formatTime(schedule.totalEstimatedSec)}</Text>
            </View>

            {schedule.items.length === 0 ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Nenhuma etapa pendente — ou nenhuma receita está planejada para este dia.
                </Text>
              </View>
            ) : (
              schedule.items.map((item) => (
                <Pressable
                  key={item.stepId}
                  style={styles.itemRow}
                  onPress={() => completeStep(item.stepId)}
                >
                  <View style={styles.checkbox}>
                    <Feather name="square" size={18} color={colors.textTertiary} />
                  </View>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemMeta}>
                      {formatTime(item.startAtSec)}–{formatTime(item.endAtSec)} · {item.recipeTitle}
                    </Text>
                    <Text style={styles.itemText}>{item.stepText}</Text>
                    {!!item.timerSec && (
                      <View style={styles.timerTag}>
                        <Feather name="clock" size={12} color={colors.textSecondary} />
                        <Text style={styles.timerText}>Temporizador: {Math.round(item.timerSec / 60)} min</Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              ))
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', paddingHorizontal: spacing.l, paddingTop: spacing.s },
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  title: { marginTop: spacing.s },
  subtitle: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginTop: spacing.s, marginBottom: spacing.l },
  spinner: { marginVertical: spacing.xxl },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
  },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, textAlign: 'center' },
  totalBox: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.m,
    padding: spacing.l,
    marginBottom: spacing.l,
    alignItems: 'center',
  },
  totalLabel: { fontSize: 11, letterSpacing: 1, fontWeight: '600', color: colors.textTertiary, marginBottom: spacing.xs },
  totalValue: { fontSize: 28, fontWeight: '700', color: colors.ink },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    gap: spacing.m,
  },
  checkbox: { paddingTop: 2 },
  itemInfo: { flex: 1 },
  itemMeta: { fontSize: 12, color: colors.textTertiary, marginBottom: 2 },
  itemText: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  timerTag: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs, gap: 6 },
  timerText: { fontSize: 12, color: colors.textSecondary },
});
