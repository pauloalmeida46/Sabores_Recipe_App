import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, Button, Placeholder } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { getSharedCollection, SharedCollectionResult } from '../api/collections';

/**
 * US-053 (RF93-94) AC2/AC3 — opens a collection shared via a plain token (no
 * real deep-link scheme needed, per the task notes: the recipient just
 * pastes the token here). Public endpoint, no session required.
 */
export function SharedCollectionScreen({ navigation, route }: RootScreenProps<'SharedCollection'>) {
  const [token, setToken] = useState(route.params?.token ?? '');
  const [loading, setLoading] = useState(false);
  // AC3 — "informar quando o link expirou": the backend distinguishes an
  // expired link from an unknown/invalid one in its error message (see
  // collections.service.ts#getShared), so this just surfaces that message
  // as-is rather than collapsing both into one generic error.
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SharedCollectionResult | null>(null);

  function load(t: string) {
    const trimmed = t.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setResult(null);
    getSharedCollection(trimmed)
      .then(setResult)
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível abrir esta coleção.');
      })
      .finally(() => setLoading(false));
  }

  // Auto-opens when a token was passed in directly (e.g. from a future deep link).
  useEffect(() => {
    if (route.params?.token) load(route.params.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
            <Feather name="chevron-left" size={22} color={colors.ink} />
          </Pressable>
          <Text style={typography.screenTitle}>Coleção compartilhada</Text>
          <View style={{ width: 22 }} />
        </View>

        <Text style={styles.label}>CÓDIGO DA COLEÇÃO</Text>
        <TextInput
          value={token}
          onChangeText={setToken}
          placeholder="Cole aqui o código recebido"
          placeholderTextColor={colors.textTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Button label="Abrir coleção" onPress={() => load(token)} disabled={!token.trim() || loading} loading={loading} style={styles.openButton} />

        {!loading && error && (
          <View style={styles.infoBox}>
            <Feather name="alert-triangle" size={16} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {!loading && !error && result && (
          <>
            <Text style={[typography.cardTitle, styles.collectionTitle]}>{result.collection.name}</Text>
            {result.recipes.length === 0 && <Text style={styles.hint}>Esta coleção ainda não tem receitas.</Text>}
            {result.recipes.map((recipe) => (
              <Pressable
                key={recipe.id}
                style={styles.row}
                onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
              >
                <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} coverBucket={recipe.coverBucket} rounded style={styles.thumb} />
                <View style={styles.rowInfo}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {recipe.title}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {recipe.durationMin} min · {recipe.difficulty}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.textTertiary} />
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.s,
    marginBottom: spacing.xl,
  },
  label: { fontSize: 11, letterSpacing: 1, fontWeight: '600', color: colors.textTertiary, marginBottom: spacing.s },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    fontSize: 14,
    color: colors.ink,
  },
  openButton: { marginTop: spacing.l },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.s,
    marginTop: spacing.xl,
    padding: spacing.l,
    borderRadius: radii.m,
    backgroundColor: 'rgba(156, 59, 52, 0.12)',
  },
  errorText: { flex: 1, fontSize: 13, color: colors.danger, lineHeight: 19 },
  hint: { fontSize: 13, color: colors.textTertiary, marginTop: spacing.m },
  collectionTitle: { marginTop: spacing.xl, marginBottom: spacing.m },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  thumb: { width: 48, height: 48, borderRadius: radii.s },
  rowInfo: { flex: 1, marginLeft: spacing.m, marginRight: spacing.m },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  rowMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
});
