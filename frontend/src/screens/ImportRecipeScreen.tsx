import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Screen, HeaderBar, FormField, Button } from '../components';
import { colors, radii, spacing } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { importRecipeFromText, importRecipeFromUrl } from '../api/recipes';

/**
 * US-009 — "Importar receita a partir de link ou arquivo de texto". Two
 * independent entry points (URL field + .txt file picker) that both end up
 * calling the real backend extractors (see import.service.ts) and, on
 * success, hand the parsed draft to the structured editor for review — the
 * user always sees/edits the result before anything is saved, same as the
 * photo-recognition flow (AC: review before save).
 *
 * On failure, the error is shown inline (reusing the app's danger error-box
 * pattern) and the inputs stay filled in: editing the URL/re-picking the
 * file and pressing the button again is the retry affordance (AC: clear
 * error + lets the user retry), matching how errors work elsewhere in the app
 * (e.g. SignUpScreen, NewRecipeFormScreen) rather than a dedicated "Retry" button.
 */
export function ImportRecipeScreen({ navigation }: RootScreenProps<'ImportRecipe'>) {
  const [url, setUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [importingUrl, setImportingUrl] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const busy = importingUrl || importingFile;

  async function handleImportUrl() {
    const trimmed = url.trim();
    if (!trimmed) {
      setUrlError('Cole o link da receita para importar.');
      return;
    }
    setUrlError(null);
    setFileError(null);
    setImportingUrl(true);
    try {
      const draft = await importRecipeFromUrl(trimmed);
      navigation.navigate('NewRecipeForm', { importedDraft: draft });
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Não foi possível importar esse link.');
    } finally {
      setImportingUrl(false);
    }
  }

  async function readPickedFileAsText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
    // Web: the picker result carries a real browser File, which has its own
    // .text() — reading it this way avoids round-tripping through
    // expo-file-system, which doesn't support blob: uris the same way.
    if (asset.file) {
      return asset.file.text();
    }
    // Native (iOS/Android): read the local copied file by its uri.
    return FileSystem.readAsStringAsync(asset.uri);
  }

  async function handlePickFile() {
    setUrlError(null);
    setFileError(null);
    let result: DocumentPicker.DocumentPickerResult;
    try {
      result = await DocumentPicker.getDocumentAsync({ type: ['text/plain', 'text/*'] });
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Não foi possível abrir o seletor de arquivos.');
      return;
    }
    if (result.canceled || !result.assets?.length) return;

    setImportingFile(true);
    try {
      const text = await readPickedFileAsText(result.assets[0]);
      const draft = await importRecipeFromText(text);
      navigation.navigate('NewRecipeForm', { importedDraft: draft });
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Não foi possível importar esse arquivo.');
    } finally {
      setImportingFile(false);
    }
  }

  return (
    <Screen>
      <HeaderBar title="Importar receita" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.subtitle}>
          Importe uma receita de um site ou de um arquivo de texto — você revisa e completa os
          dados antes de salvar.
        </Text>

        <Text style={styles.sectionLabel}>DE UM LINK</Text>
        <FormField
          label="URL da receita"
          value={url}
          onChangeText={(text) => {
            setUrl(text);
            if (urlError) setUrlError(null);
          }}
          placeholder="https://exemplo.com/receita"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        {!!urlError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{urlError}</Text>
          </View>
        )}
        <Button
          label="Importar do link"
          onPress={handleImportUrl}
          loading={importingUrl}
          disabled={busy}
          style={styles.actionButton}
        />

        <View style={styles.divider} />

        <Text style={styles.sectionLabel}>DE UM ARQUIVO</Text>
        <Text style={styles.helperText}>
          Carregue um arquivo .txt com a receita (um título, uma seção "Ingredientes" e uma seção
          "Modo de preparo").
        </Text>
        {!!fileError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{fileError}</Text>
          </View>
        )}
        <Button
          label="Carregar arquivo de texto (.txt)"
          variant="secondary"
          onPress={handlePickFile}
          loading={importingFile}
          disabled={busy}
          style={styles.actionButton}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  subtitle: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: spacing.xl },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  helperText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginBottom: spacing.m },
  errorBox: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.m,
  },
  errorText: { fontSize: 13, color: colors.danger, lineHeight: 19 },
  actionButton: { marginTop: spacing.s },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
    marginVertical: spacing.xl,
  },
});
