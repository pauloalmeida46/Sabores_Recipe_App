import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Screen, HeaderBar, Placeholder, Chip, FormField } from '../components';
import { colors, radii, spacing } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getCookHistory, CookHistoryListItem } from '../api/recipes';
import { resolveImageUrl } from '../api/config';

const RATING_OPTIONS = [1, 2, 3, 4, 5];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** US-048 — "consultar histórico de receitas preparadas": list + date/rating filters. */
export function CookHistoryScreen({ navigation }: RootScreenProps<'CookHistory'>) {
  const [entries, setEntries] = useState<CookHistoryListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minRating, setMinRating] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getCookHistory({
      dateFrom: dateFrom.trim() || undefined,
      dateTo: dateTo.trim() || undefined,
      minRating: minRating ?? undefined,
    })
      .then(setEntries)
      .catch((err) => {
        setEntries([]);
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o histórico.');
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, dateTo, minRating]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  // Re-fetch (debounced) whenever a filter changes.
  useEffect(() => {
    const timeout = setTimeout(load, 300);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, dateTo, minRating]);

  function handlePickMinRating(value: number) {
    setMinRating((prev) => (prev === value ? null : value));
  }

  return (
    <Screen>
      <HeaderBar title="Histórico de receitas" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.dateRow}>
          <View style={styles.dateField}>
            <FormField
              label="De"
              placeholder="AAAA-MM-DD"
              value={dateFrom}
              onChangeText={setDateFrom}
              autoCapitalize="none"
            />
          </View>
          <View style={styles.dateField}>
            <FormField
              label="Até"
              placeholder="AAAA-MM-DD"
              value={dateTo}
              onChangeText={setDateTo}
              autoCapitalize="none"
            />
          </View>
        </View>

        <Text style={styles.filterLabel}>NOTA MÍNIMA</Text>
        <View style={styles.chipsRow}>
          {RATING_OPTIONS.map((value) => (
            <Chip
              key={value}
              label={`${value}+ ★`}
              selected={minRating === value}
              onPress={() => handlePickMinRating(value)}
            />
          ))}
        </View>

        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        )}

        {!loading && !error && entries.length === 0 && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>
              Nenhuma receita preparada encontrada{dateFrom || dateTo || minRating ? ' com esses filtros.' : ' ainda.'}
            </Text>
          </View>
        )}

        {!loading &&
          !error &&
          entries.map((entry) => (
            <Pressable
              key={entry.id}
              style={styles.row}
              onPress={() => navigation.navigate('RecipeDetail', { recipeId: entry.recipeId })}
            >
              <Placeholder glyph={entry.recipeGlyph} imageUrl={entry.recipeImageUrl} rounded style={styles.thumb} />
              <View style={styles.rowContent}>
                <Text style={styles.title} numberOfLines={2}>
                  {entry.recipeTitle}
                </Text>
                <Text style={styles.meta}>{formatDate(entry.completedAt)}</Text>
                {entry.rating != null && (
                  <View style={styles.ratingRow}>
                    <Ionicons name="star" size={12} color={colors.ink} />
                    <Text style={styles.ratingText}>{entry.rating}</Text>
                  </View>
                )}
                {!!entry.note && (
                  <Text style={styles.note} numberOfLines={2}>
                    {entry.note}
                  </Text>
                )}
              </View>
              {!!entry.photoUrl && <Image source={{ uri: resolveImageUrl(entry.photoUrl) }} style={styles.photo} />}
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>
          ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  dateRow: { flexDirection: 'row', gap: spacing.m },
  dateField: { flex: 1 },
  filterLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.l },
  spinner: { marginVertical: spacing.xxl },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
    marginTop: spacing.m,
  },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    gap: spacing.m,
  },
  thumb: { width: 56, height: 56, borderRadius: radii.s },
  rowContent: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  ratingText: { fontSize: 12, color: colors.ink, fontWeight: '600' },
  note: { fontSize: 12, color: colors.textTertiary, marginTop: 4 },
  photo: { width: 40, height: 40, borderRadius: radii.s },
});
