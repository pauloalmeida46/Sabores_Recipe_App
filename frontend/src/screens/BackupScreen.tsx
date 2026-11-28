import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Feather } from '@expo/vector-icons';
import { Screen, HeaderBar, FormField, Button } from '../components';
import { colors, radii, spacing } from '../theme';
import { RootScreenProps } from '../navigation/types';
import {
  EncryptedBackupPayload,
  exportEncryptedBackup,
  importEncryptedBackup,
  listBackups,
  restoreBackup,
} from '../api/backup';

/**
 * US-065/066 (RF113-116) — "Backup e nuvem": automatic daily backups of the
 * recipe catalog (list + on-demand restore) and a real, password-protected
 * AES-256-GCM encrypted export/import of this account's own data (recipes it
 * created, pantry, cook history, notes). See backend/src/modules/backup for
 * the full implementation — this screen is just the UI around it.
 */
export function BackupScreen({ navigation }: RootScreenProps<'Backup'>) {
  const [dates, setDates] = useState<string[]>([]);
  const [loadingDates, setLoadingDates] = useState(true);
  const [datesError, setDatesError] = useState<string | null>(null);
  const [restoringDate, setRestoringDate] = useState<string | null>(null);

  const [exportPassword, setExportPassword] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [importPassword, setImportPassword] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadDates = useCallback(() => {
    setLoadingDates(true);
    setDatesError(null);
    listBackups()
      .then((result) => setDates(result.dates))
      .catch((err) => {
        setDates([]);
        setDatesError(err instanceof Error ? err.message : 'Não foi possível carregar os backups.');
      })
      .finally(() => setLoadingDates(false));
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', loadDates);
    return unsubscribe;
  }, [navigation, loadDates]);

  function confirmRestore(date: string) {
    Alert.alert(
      'Restaurar backup',
      `Isso substitui as receitas atuais pelas do backup de ${date}. Essa ação não pode ser desfeita. Deseja continuar?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Restaurar', style: 'destructive', onPress: () => doRestore(date) },
      ]
    );
  }

  async function doRestore(date: string) {
    setRestoringDate(date);
    try {
      const result = await restoreBackup(date);
      Alert.alert(
        'Backup restaurado',
        `${result.recipesRestored} receita(s) restaurada(s) a partir de ${result.restoredFrom}.`
      );
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível restaurar o backup.');
    } finally {
      setRestoringDate(null);
    }
  }

  async function handleExport() {
    if (exportPassword.length < 8) {
      setExportError('A senha deve ter ao menos 8 caracteres.');
      return;
    }
    setExportError(null);
    setExporting(true);
    try {
      const payload = await exportEncryptedBackup(exportPassword);
      const baseName = `sabores-backup-${payload.createdAt.slice(0, 10)}`;
      const fileName = `${baseName}.json`;
      const content = JSON.stringify(payload, null, 2);

      // Android — a real folder picker (Storage Access Framework), so the
      // file lands somewhere visible (e.g. Downloads) instead of only this
      // app's private sandbox. A bare Share.share() with a file:// URI from
      // that sandbox is unreliable on Android as a way to actually SAVE the
      // file anywhere — most share targets can't read it, only hand it off
      // to another app (WhatsApp, a text editor...). iOS keeps the path
      // below as-is: its own share sheet already has a working "Salvar em
      // Arquivos" option, so there's nothing to fix there.
      if (Platform.OS === 'android') {
        const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permission.granted) {
          const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
            permission.directoryUri,
            baseName,
            'application/json'
          );
          await FileSystem.writeAsStringAsync(fileUri, content);
          Alert.alert(
            'Backup exportado',
            `Arquivo "${fileName}" salvo na pasta escolhida. Guarde a senha: sem ela, ninguém consegue abrir o arquivo.`
          );
          setExportPassword('');
          return;
        }
        // Picker cancelled/denied — fall through to the share-sheet path
        // below so export still works somehow instead of dead-ending.
      }

      const fileUri = `${FileSystem.documentDirectory ?? ''}${fileName}`;
      await FileSystem.writeAsStringAsync(fileUri, content);
      try {
        await Share.share(
          Platform.OS === 'web' ? { message: content, title: fileName } : { url: fileUri, title: fileName }
        );
      } catch {
        // Sharing is best-effort — the file is already saved locally either way.
      }
      Alert.alert('Backup exportado', `Arquivo salvo como ${fileName}. Guarde a senha: sem ela, ninguém consegue abrir o arquivo.`);
      setExportPassword('');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Não foi possível exportar o backup.');
    } finally {
      setExporting(false);
    }
  }

  async function readPickedFileAsText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
    if (asset.file) return asset.file.text();
    return FileSystem.readAsStringAsync(asset.uri);
  }

  async function handleImport() {
    if (!importPassword) {
      setImportError('Informe a senha usada na exportação.');
      return;
    }
    setImportError(null);
    setImportSuccess(null);

    let result: DocumentPicker.DocumentPickerResult;
    try {
      result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'] });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Não foi possível abrir o seletor de arquivos.');
      return;
    }
    if (result.canceled || !result.assets?.length) return;

    setImporting(true);
    try {
      const text = await readPickedFileAsText(result.assets[0]);
      let file: EncryptedBackupPayload;
      try {
        file = JSON.parse(text);
      } catch {
        throw new Error('Arquivo inválido: não é um backup criptografado reconhecível (JSON esperado).');
      }
      const imported = await importEncryptedBackup(importPassword, file);
      setImportSuccess(
        `Importado: ${imported.imported.recipes} receita(s), ${imported.imported.pantryItems} item(ns) de despensa, ` +
          `${imported.imported.cookHistoryEntries} histórico(s), ${imported.imported.recipeNotes} anotação(ões).`
      );
      setImportPassword('');
    } catch (err) {
      // Backend's exact messages for the two documented failure paths
      // ("Arquivo corrompido ou adulterado..." / "Senha incorreta...") are
      // shown verbatim here, never replaced with a generic message.
      setImportError(err instanceof Error ? err.message : 'Não foi possível importar o backup.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <Screen>
      <HeaderBar title="Backup e nuvem" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionLabel}>BACKUP AUTOMÁTICO DIÁRIO</Text>
        <Text style={styles.helperText}>
          O servidor guarda uma cópia do catálogo de receitas uma vez por dia. Você pode restaurar o
          catálogo a partir de qualquer backup disponível — isso substitui as receitas atuais.
        </Text>

        {loadingDates && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
        {!loadingDates && !!datesError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{datesError}</Text>
          </View>
        )}
        {!loadingDates && !datesError && dates.length === 0 && (
          <Text style={styles.helperText}>Nenhum backup disponível ainda.</Text>
        )}
        {!loadingDates &&
          dates.map((date) => (
            <View key={date} style={styles.backupRow}>
              <View style={styles.backupRowText}>
                <Feather name="archive" size={16} color={colors.ink} />
                <Text style={styles.backupRowLabel}>{date}</Text>
              </View>
              <Pressable
                onPress={() => confirmRestore(date)}
                disabled={restoringDate !== null}
                style={styles.restoreButton}
              >
                {restoringDate === date ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <Text style={styles.restoreButtonText}>Restaurar</Text>
                )}
              </Pressable>
            </View>
          ))}

        <View style={styles.divider} />

        <Text style={styles.sectionLabel}>EXPORTAR BACKUP CRIPTOGRAFADO</Text>
        <Text style={styles.helperText}>
          Gera um arquivo com suas receitas, despensa, histórico e anotações, protegido por senha
          (criptografia AES-256). Guarde a senha — ela não é salva em nenhum lugar.
        </Text>
        <FormField
          label="Senha do arquivo"
          placeholder="Mínimo 8 caracteres"
          secureEntry
          value={exportPassword}
          onChangeText={(text) => {
            setExportPassword(text);
            if (exportError) setExportError(null);
          }}
        />
        {!!exportError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{exportError}</Text>
          </View>
        )}
        <Button
          label="Exportar backup criptografado"
          onPress={handleExport}
          loading={exporting}
          disabled={exporting || importing}
          style={styles.actionButton}
        />

        <View style={styles.divider} />

        <Text style={styles.sectionLabel}>IMPORTAR BACKUP CRIPTOGRAFADO</Text>
        <Text style={styles.helperText}>
          Selecione um arquivo exportado anteriormente e informe a mesma senha usada na exportação.
          O arquivo é verificado (integridade + senha) antes de qualquer alteração nos seus dados.
        </Text>
        <FormField
          label="Senha do arquivo"
          placeholder="Senha usada na exportação"
          secureEntry
          value={importPassword}
          onChangeText={(text) => {
            setImportPassword(text);
            if (importError) setImportError(null);
            if (importSuccess) setImportSuccess(null);
          }}
        />
        {!!importError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{importError}</Text>
          </View>
        )}
        {!!importSuccess && (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{importSuccess}</Text>
          </View>
        )}
        <Button
          label="Selecionar arquivo e importar"
          variant="secondary"
          onPress={handleImport}
          loading={importing}
          disabled={exporting || importing}
          style={styles.actionButton}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  spinner: { marginVertical: spacing.l },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
    marginTop: spacing.l,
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
  successBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.m,
  },
  successText: { fontSize: 13, color: colors.ink, lineHeight: 19 },
  actionButton: { marginTop: spacing.s },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
    marginVertical: spacing.xl,
  },
  backupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  backupRowText: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  backupRowLabel: { fontSize: 14, color: colors.ink },
  restoreButton: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    minWidth: 84,
    alignItems: 'center',
  },
  restoreButtonText: { fontSize: 13, color: colors.ink, fontWeight: '600' },
});
