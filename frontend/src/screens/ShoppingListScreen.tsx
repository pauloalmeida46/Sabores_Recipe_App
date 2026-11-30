import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, HeaderBar, Button, ProgressBar, FormField } from '../components';
import {
  addShoppingListItem,
  clearShoppingList,
  deleteShoppingListItem,
  getShoppingList,
  patchShoppingListItem,
  ShoppingListItem,
  ShoppingListResult,
} from '../api/shoppingList';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';

/** US-057 — "Lista de Compras": live-computed from the weekly plan + pantry, never a static mock. */
export function ShoppingListScreen({ navigation }: RootScreenProps<'ShoppingList'>) {
  const [list, setList] = useState<ShoppingListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getShoppingList()
      .then(setList)
      .catch((err) => setError(err instanceof Error ? err.message : 'Não foi possível carregar a lista.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return navigation.addListener('focus', load);
  }, [navigation, load]);

  // US-057 — toggling a checkbox: optimistic update, reverted on failure
  // (same pattern as ProfileScreen.tsx's restriction/allergen toggles).
  const toggleChecked = (item: ShoppingListItem) => {
    if (!list) return;
    const nextChecked = !item.checked;
    setList(applyItemPatch(list, item.id, { checked: nextChecked }));
    patchShoppingListItem(item.id, { checked: nextChecked }).catch((err) => {
      setList((prev) => (prev ? applyItemPatch(prev, item.id, { checked: item.checked }) : prev));
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível atualizar o item.');
    });
  };

  // "x" per row — optimistic removal, reverted (by reloading) on failure.
  const removeItem = (item: ShoppingListItem) => {
    if (!list) return;
    const previous = list;
    setList(removeItemFromList(list, item.id));
    deleteShoppingListItem(item.id).catch((err) => {
      setList(previous);
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível remover o item.');
    });
  };

  // --- "+ Adicionar item manualmente" form (US-057) ---
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newQuantity, setNewQuantity] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  async function handleAddManualItem() {
    const quantity = Number(newQuantity.replace(',', '.'));
    if (!newName.trim()) {
      setAddError('Informe o nome do item.');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setAddError('Informe uma quantidade válida.');
      return;
    }
    if (!newUnit.trim()) {
      setAddError('Informe a unidade.');
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      await addShoppingListItem({
        name: newName.trim(),
        quantity,
        unit: newUnit.trim(),
        category: newCategory.trim() || undefined,
      });
      setNewName('');
      setNewQuantity('');
      setNewUnit('');
      setNewCategory('');
      setAddFormOpen(false);
      load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Não foi possível adicionar o item.');
    } finally {
      setAdding(false);
    }
  }

  // "Limpar lista de compras" — removes every manual item and dismisses
  // every plan-derived item, then reloads (the list comes back empty).
  const [clearing, setClearing] = useState(false);

  function handleClearList() {
    Alert.alert(
      'Limpar lista de compras',
      'Isso remove todos os itens da lista (manuais e vindos do plano da semana). Deseja continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar',
          style: 'destructive',
          onPress: () => {
            setClearing(true);
            clearShoppingList()
              .then(load)
              .catch((err) => Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível limpar a lista.'))
              .finally(() => setClearing(false));
          },
        },
      ]
    );
  }

  const totalItems = list?.categories.reduce((sum, c) => sum + c.items.length, 0) ?? 0;
  const checkedCount = list?.categories.reduce((sum, c) => sum + c.items.filter((i) => i.checked).length, 0) ?? 0;

  return (
    <Screen>
      <HeaderBar onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[typography.screenTitle, styles.title]}>Lista de Compras</Text>

        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
            <Button label="Tentar novamente" variant="secondary" onPress={load} style={styles.retryButton} />
          </View>
        )}

        {!loading && !error && list && (
          <>
            <View style={styles.progressHeader}>
              <Text style={styles.progressLabel}>
                {checkedCount} de {totalItems} itens
              </Text>
            </View>
            <ProgressBar progress={totalItems > 0 ? checkedCount / totalItems : 0} style={styles.progressBar} />

            {totalItems === 0 && (
              <Text style={styles.emptyText}>
                Nada por aqui ainda — planeje refeições na sua semana ou adicione um item manualmente.
              </Text>
            )}

            {list.categories.map((group) => (
              <View key={group.category} style={styles.categoryBlock}>
                <Text style={styles.categoryLabel}>{group.category.toUpperCase()}</Text>
                {group.items.map((item) => (
                  <View key={item.id} style={styles.row}>
                    <Pressable style={styles.rowMain} onPress={() => toggleChecked(item)}>
                      <View style={[styles.checkbox, item.checked && styles.checkboxChecked]}>
                        {item.checked && <Feather name="check" size={13} color={colors.white} />}
                      </View>
                      <Text style={[styles.itemName, item.checked && styles.itemChecked]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.itemQty, item.checked && styles.itemChecked]}>
                        {formatQuantity(item.quantity)} {item.unit}
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => removeItem(item)} hitSlop={8} style={styles.removeButton}>
                      <Feather name="x" size={16} color={colors.textTertiary} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ))}

            {addFormOpen ? (
              <View style={styles.addForm}>
                <FormField label="Nome" value={newName} onChangeText={setNewName} placeholder="Ex: Tomate" />
                <FormField
                  label="Quantidade"
                  value={newQuantity}
                  onChangeText={setNewQuantity}
                  keyboardType="numeric"
                  placeholder="Ex: 2"
                />
                <FormField label="Unidade" value={newUnit} onChangeText={setNewUnit} placeholder="Ex: kg, unid." />
                <FormField
                  label="Categoria (opcional)"
                  value={newCategory}
                  onChangeText={setNewCategory}
                  placeholder="Deixe em branco para categorizar automaticamente"
                />
                {!!addError && <Text style={styles.errorText}>{addError}</Text>}
                <View style={styles.addFormActions}>
                  <Button
                    label="Cancelar"
                    variant="ghost"
                    onPress={() => {
                      setAddFormOpen(false);
                      setAddError(null);
                    }}
                    style={styles.addFormActionButton}
                  />
                  <Button
                    label="Adicionar"
                    onPress={handleAddManualItem}
                    loading={adding}
                    style={styles.addFormActionButton}
                  />
                </View>
              </View>
            ) : (
              <Button
                label="+ Adicionar item manualmente"
                variant="secondary"
                style={styles.addButton}
                onPress={() => setAddFormOpen(true)}
              />
            )}

            {totalItems > 0 && (
              <Button
                label="Limpar lista de compras"
                variant="ghost"
                onPress={handleClearList}
                loading={clearing}
                style={styles.clearButton}
              />
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function formatQuantity(quantity: number): string {
  return Number.isInteger(quantity) ? String(quantity) : quantity.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function applyItemPatch(
  list: ShoppingListResult,
  itemId: string,
  patch: Partial<ShoppingListItem>
): ShoppingListResult {
  return {
    ...list,
    categories: list.categories.map((group) => ({
      ...group,
      items: group.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
    })),
  };
}

function removeItemFromList(list: ShoppingListResult, itemId: string): ShoppingListResult {
  return {
    ...list,
    categories: list.categories
      .map((group) => ({ ...group, items: group.items.filter((item) => item.id !== itemId) }))
      .filter((group) => group.items.length > 0),
  };
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  title: { marginBottom: spacing.m },
  spinner: { marginVertical: spacing.xl },
  infoBox: { paddingVertical: spacing.l },
  infoText: { fontSize: 14, color: colors.textSecondary, marginBottom: spacing.m },
  retryButton: { alignSelf: 'flex-start' },
  emptyText: { fontSize: 14, color: colors.textSecondary, marginBottom: spacing.l },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.s },
  progressLabel: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  progressBar: { marginBottom: spacing.xl },
  categoryBlock: { marginBottom: spacing.l },
  categoryLabel: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
  },
  removeButton: { padding: spacing.s },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radii.s,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.m,
  },
  checkboxChecked: { backgroundColor: colors.black, borderColor: colors.black },
  itemName: { flex: 1, fontSize: 15, color: colors.ink },
  itemQty: { fontSize: 14, color: colors.textSecondary },
  itemChecked: { textDecorationLine: 'line-through', color: colors.textTertiary },
  addButton: { marginTop: spacing.l },
  addForm: { marginTop: spacing.l, paddingTop: spacing.l, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
  addFormActions: { flexDirection: 'row', gap: spacing.m },
  addFormActionButton: { flex: 1 },
  errorText: { fontSize: 12, color: colors.danger, marginBottom: spacing.m },
  clearButton: { marginTop: spacing.l },
});
