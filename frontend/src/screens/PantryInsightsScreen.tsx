import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Screen, HeaderBar, SectionHeader, StatTile, Badge } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getRestockSuggestions, getWasteAnalysis, RestockSuggestion, WasteAnalysis } from '../api/pantry';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR');
}

function confidenceTone(confidence: RestockSuggestion['confidence']): 'solid' | 'outline' | 'muted' {
  if (confidence === 'Alta') return 'solid';
  if (confidence === 'Média') return 'outline';
  return 'muted';
}

export function PantryInsightsScreen({ navigation }: RootScreenProps<'PantryInsights'>) {
  const [restock, setRestock] = useState<RestockSuggestion[]>([]);
  const [waste, setWaste] = useState<WasteAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([getRestockSuggestions(), getWasteAnalysis()])
      .then(([restockResult, wasteResult]) => {
        setRestock(restockResult.suggestions);
        setWaste(wasteResult);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar os insights da despensa.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  return (
    <Screen>
      <HeaderBar title="Insights da despensa" onBack={() => navigation.goBack()} />

      {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

      {!loading && error && (
        <View style={styles.content}>
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        </View>
      )}

      {!loading && !error && (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.section}>
            <SectionHeader label="Sugestões de reposição" />
            {restock.length === 0 ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Ainda não há histórico de consumo suficiente para sugerir uma periodicidade de
                  reposição. Remova itens não perecíveis pela despensa ao longo do tempo para
                  desbloquear essa sugestão.
                </Text>
              </View>
            ) : (
              restock.map((suggestion) => (
                <View key={suggestion.itemName} style={styles.restockRow}>
                  <View style={styles.restockInfo}>
                    <Text style={styles.restockName}>{suggestion.itemName}</Text>
                    <Text style={styles.restockDetail}>
                      A cada ~{Math.round(suggestion.averageIntervalDays)} dias · última reposição em{' '}
                      {formatDate(suggestion.lastConsumedAt)}
                    </Text>
                    <Text style={styles.restockDetail}>
                      Próxima sugerida: {formatDate(suggestion.nextSuggestedAt)}
                    </Text>
                  </View>
                  <Badge label={suggestion.confidence} tone={confidenceTone(suggestion.confidence)} />
                </View>
              ))
            )}
          </View>

          <View style={styles.section}>
            <SectionHeader label="Análise de desperdício" />
            {!waste || waste.empty ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Nenhum descarte registrado neste mês — não há histórico suficiente para estimar o
                  desperdício ainda.
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.statsRow}>
                  <StatTile value={waste.totalDiscardedItems} label="itens descartados" />
                  <StatTile
                    value={`R$ ${waste.estimatedWastedValue.toFixed(2)}`}
                    label="valor estimado perdido"
                    highlighted
                  />
                </View>

                <View style={styles.categoryBlock}>
                  {Object.entries(waste.byCategory).map(([category, count]) => (
                    <View key={category} style={styles.categoryRow}>
                      <Text style={styles.categoryName}>{category}</Text>
                      <Text style={styles.categoryCount}>
                        {count} {count === 1 ? 'item' : 'itens'}
                      </Text>
                    </View>
                  ))}
                </View>

                <Text style={styles.tipsTitle}>Dicas para reduzir o desperdício</Text>
                {waste.tips.map((tip) => (
                  <Text key={tip} style={styles.tipText}>
                    • {tip}
                  </Text>
                ))}
              </>
            )}
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.l,
    paddingBottom: spacing.xxxl,
  },
  spinner: {
    marginVertical: spacing.xl,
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
  },
  section: {
    marginBottom: spacing.xl,
  },
  restockRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    gap: spacing.m,
  },
  restockInfo: {
    flex: 1,
  },
  restockName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  restockDetail: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.m,
    marginBottom: spacing.l,
  },
  categoryBlock: {
    marginBottom: spacing.l,
  },
  categoryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  categoryName: {
    fontSize: 14,
    color: colors.ink,
  },
  categoryCount: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  tipsTitle: {
    ...typography.sectionLabel,
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  tipText: {
    fontSize: 13,
    color: colors.ink,
    lineHeight: 19,
    marginBottom: spacing.xs,
  },
});
