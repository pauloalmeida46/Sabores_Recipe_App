import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Screen, Button, Placeholder } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import {
  addRecipeToCollection,
  createCollection,
  deleteCollection,
  listCollections,
  removeRecipeFromCollection,
  shareCollection,
  Collection,
} from '../api/collections';
import { getRecipe, listRecipes, RecipeDetail } from '../api/recipes';
import { useSession } from '../state/SessionContext';

/**
 * US-053 (RF93-94) — "Organizar receitas em coleções/pastas temáticas".
 * A recipe can sit in any number of collections at once (membership is just
 * array-inclusion server-side, see collections.types.ts) — nothing here
 * prevents adding the same recipe to a second or third collection.
 */
export function CollectionsScreen({ navigation }: RootScreenProps<'Collections'>) {
  const { user } = useSession();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [recipes, setRecipes] = useState<RecipeDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  // Collection currently open in the detail sheet, if any.
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mutatingRecipeId, setMutatingRecipeId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);

  // `recipes` (above) only ever holds the account's OWN recipes (same fetch
  // as the "Receitas" tab) — a collection can also hold someone else's
  // recipe (added from the feed/community), which won't be in there. Rather
  // than silently dropping those from the detail sheet, they're resolved
  // one by one via `getRecipe` (works for any visible recipe, not just your
  // own) and kept here, keyed by id.
  const [otherRecipesById, setOtherRecipesById] = useState<Map<string, RecipeDetail>>(new Map());
  const [loadingOtherRecipes, setLoadingOtherRecipes] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([listCollections(), listRecipes()])
      .then(([c, r]) => {
        setCollections(c);
        setRecipes(r);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar as coleções.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => navigation.addListener('focus', load), [navigation, load]);

  const recipesById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const openCollection = collections.find((c) => c.id === openCollectionId) ?? null;

  // Fetches, one by one, any recipe in the now-open collection that isn't
  // one of the account's own (so it wasn't in `recipesById` already).
  useEffect(() => {
    if (!openCollection) return;
    const missingIds = openCollection.recipeIds.filter((id) => !recipesById.has(id) && !otherRecipesById.has(id));
    if (missingIds.length === 0) return;
    let cancelled = false;
    setLoadingOtherRecipes(true);
    Promise.all(
      missingIds.map((id) =>
        getRecipe(id)
          .then((recipe) => [id, recipe] as const)
          .catch(() => null)
      )
    ).then((results) => {
      if (cancelled) return;
      setOtherRecipesById((prev) => {
        const next = new Map(prev);
        for (const entry of results) {
          if (entry) next.set(entry[0], entry[1]);
        }
        return next;
      });
      setLoadingOtherRecipes(false);
    });
    return () => {
      cancelled = true;
    };
  }, [openCollection, recipesById, otherRecipesById]);

  function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    createCollection(name)
      .then((created) => {
        setCollections((prev) => [...prev, created]);
        setNewName('');
      })
      .catch((err) => {
        Alert.alert('Erro ao criar coleção', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setCreating(false));
  }

  function handleDelete(collection: Collection) {
    Alert.alert('Excluir coleção', `Excluir "${collection.name}"? As receitas em si não são apagadas.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          deleteCollection(collection.id)
            .then(() => setCollections((prev) => prev.filter((c) => c.id !== collection.id)))
            .catch((err) => {
              Alert.alert('Erro ao excluir', err instanceof Error ? err.message : 'Tente novamente.');
            });
        },
      },
    ]);
  }

  function openDetail(collection: Collection) {
    setOpenCollectionId(collection.id);
    setShareToken(null);
  }

  function handleAddRecipe(recipeId: string) {
    if (!openCollectionId) return;
    setMutatingRecipeId(recipeId);
    addRecipeToCollection(openCollectionId, recipeId)
      .then((updated) => {
        setCollections((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      })
      .catch((err) => {
        Alert.alert('Erro ao adicionar', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setMutatingRecipeId(null));
  }

  function handleRemoveRecipe(recipeId: string) {
    if (!openCollectionId) return;
    setMutatingRecipeId(recipeId);
    removeRecipeFromCollection(openCollectionId, recipeId)
      .then((updated) => {
        setCollections((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      })
      .catch((err) => {
        Alert.alert('Erro ao remover', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setMutatingRecipeId(null));
  }

  function handleShare() {
    if (!openCollectionId) return;
    setSharing(true);
    shareCollection(openCollectionId)
      .then((result) => setShareToken(result.token))
      .catch((err) => {
        Alert.alert('Erro ao compartilhar', err instanceof Error ? err.message : 'Tente novamente.');
      })
      .finally(() => setSharing(false));
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
            <Feather name="chevron-left" size={22} color={colors.ink} />
          </Pressable>
          <Text style={typography.screenTitle}>Minhas coleções</Text>
          <View style={{ width: 22 }} />
        </View>

        <Pressable
          style={styles.sharedLinkRow}
          onPress={() => navigation.navigate('SharedCollection', undefined)}
        >
          <Feather name="link" size={16} color={colors.ink} />
          <Text style={styles.sharedLinkText}>Abrir coleção compartilhada</Text>
          <Feather name="chevron-right" size={16} color={colors.textTertiary} />
        </Pressable>

        <View style={styles.newRow}>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder="Nome da nova coleção (ex: Jantares rápidos)"
            placeholderTextColor={colors.textTertiary}
            style={styles.newInput}
          />
          <Button label="Criar" onPress={handleCreate} disabled={!newName.trim() || creating} loading={creating} />
        </View>

        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        )}
        {!loading && !error && collections.length === 0 && (
          <Text style={styles.hint}>Você ainda não criou nenhuma coleção.</Text>
        )}
        {!loading &&
          !error &&
          collections.map((c) => (
            <Pressable key={c.id} style={styles.row} onPress={() => openDetail(c)}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>{c.name}</Text>
                <Text style={styles.rowMeta}>
                  {c.recipeIds.length} {c.recipeIds.length === 1 ? 'receita' : 'receitas'}
                </Text>
              </View>
              <Pressable onPress={() => handleDelete(c)} hitSlop={8}>
                <Feather name="trash-2" size={16} color={colors.danger} />
              </Pressable>
            </Pressable>
          ))}
      </ScrollView>

      <Modal visible={!!openCollection} transparent animationType="slide" onRequestClose={() => setOpenCollectionId(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setOpenCollectionId(null)} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={typography.eyebrow}>Coleção</Text>
          <Text style={[typography.cardTitle, styles.sheetTitle]}>{openCollection?.name}</Text>

          <ScrollView style={styles.sheetList} nestedScrollEnabled>
            {(openCollection?.recipeIds ?? []).map((id) => {
              const recipe = recipesById.get(id) ?? otherRecipesById.get(id);
              if (!recipe) {
                // Still being resolved via getRecipe (not one of the account's own) — a
                // deleted/now-private recipe also lands here forever, which is fine:
                // same silent-skip fallback the screen already had, just scoped to that one id.
                return loadingOtherRecipes ? (
                  <View key={id} style={[styles.row, styles.rowLoading]}>
                    <ActivityIndicator color={colors.ink} />
                  </View>
                ) : null;
              }
              const isOwnRecipe = !!user && recipe.createdByUserId === user.id;
              return (
                <View key={id} style={styles.row}>
                  <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} rounded style={styles.thumb} />
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {recipe.title}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {recipe.durationMin} min · {recipe.difficulty}
                      {!isOwnRecipe ? ` · por ${recipe.authorName}` : ''}
                    </Text>
                  </View>
                  {mutatingRecipeId === id ? (
                    <ActivityIndicator color={colors.ink} />
                  ) : (
                    <Pressable onPress={() => handleRemoveRecipe(id)} hitSlop={8}>
                      <Feather name="x" size={18} color={colors.textTertiary} />
                    </Pressable>
                  )}
                </View>
              );
            })}
            {(openCollection?.recipeIds.length ?? 0) === 0 && (
              <Text style={styles.hint}>Nenhuma receita nesta coleção ainda.</Text>
            )}
          </ScrollView>

          <Button
            label="+ Adicionar receita"
            variant="secondary"
            onPress={() => setPickerOpen(true)}
            style={styles.addButton}
          />

          <Button
            label={shareToken ? 'Gerar novo link' : 'Compartilhar'}
            variant="secondary"
            onPress={handleShare}
            loading={sharing}
            style={styles.addButton}
          />
          {!!shareToken && (
            <View style={styles.shareBox}>
              <Text style={styles.hint}>
                Link válido por 7 dias. Envie este código para quem deve abrir a coleção:
              </Text>
              <TextInput value={shareToken} editable={false} selectTextOnFocus style={styles.tokenInput} />
            </View>
          )}
        </SafeAreaView>
      </Modal>

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerOpen(false)} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={[typography.cardTitle, styles.sheetTitle]}>Adicionar receita</Text>
          <ScrollView style={styles.sheetList} nestedScrollEnabled>
            {recipes
              .filter((r) => !openCollection?.recipeIds.includes(r.id))
              .map((r) => (
                <Pressable key={r.id} style={styles.row} onPress={() => handleAddRecipe(r.id)}>
                  <Placeholder glyph={r.glyph} imageUrl={r.imageUrl} rounded style={styles.thumb} />
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {r.title}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {r.durationMin} min · {r.difficulty}
                    </Text>
                  </View>
                  {mutatingRecipeId === r.id ? (
                    <ActivityIndicator color={colors.ink} />
                  ) : (
                    <Feather name="plus" size={18} color={colors.textTertiary} />
                  )}
                </Pressable>
              ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
    marginBottom: spacing.l,
  },
  sharedLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
    marginBottom: spacing.l,
  },
  sharedLinkText: { flex: 1, fontSize: 14, color: colors.ink },
  newRow: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.l, alignItems: 'center' },
  newInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    fontSize: 14,
    color: colors.ink,
  },
  spinner: { marginVertical: spacing.xl },
  infoBox: { borderWidth: 1, borderColor: colors.divider, borderRadius: radii.m, padding: spacing.l },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  hint: { fontSize: 12, color: colors.textTertiary, marginVertical: spacing.s },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  rowLoading: { justifyContent: 'center' },
  rowInfo: { flex: 1, marginLeft: spacing.m, marginRight: spacing.m },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  rowMeta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  thumb: { width: 44, height: 44, borderRadius: radii.s },
  modalBackdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radii.l,
    borderTopRightRadius: radii.l,
    paddingHorizontal: spacing.l,
    paddingTop: spacing.s,
    paddingBottom: spacing.xl,
    maxHeight: '85%',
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
  sheetList: { maxHeight: 320 },
  addButton: { marginTop: spacing.l },
  shareBox: { marginTop: spacing.m },
  tokenInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    padding: spacing.m,
    fontSize: 13,
    color: colors.ink,
    marginTop: spacing.s,
  },
});
