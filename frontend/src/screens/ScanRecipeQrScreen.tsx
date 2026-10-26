import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Screen, HeaderBar, Button } from '../components';
import { colors, radii, spacing } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { compactPayloadToImportedDraft, parseRecipeQrPayload } from '../utils/recipeQr';

/**
 * US-062 (RF108) — "Ler QR code" (reading half of the share-via-QR feature).
 * Uses `expo-camera`'s `CameraView` with QR-only barcode scanning: both the
 * camera feed and the on-device decode happen entirely locally — nothing is
 * sent over the network — which is what satisfies the "sem necessidade de
 * conexão com a internet" AC. `JSON.parse`/shape-validation of the scanned
 * payload (see utils/recipeQr.ts) is also fully local.
 *
 * On a successful, valid scan, navigates to `NewRecipeForm` with an
 * `importedDraft` built from the decoded payload — the EXACT same mechanism
 * the link/text import flow uses (see ImportRecipeScreen.tsx), so the user
 * reviews/completes the recipe before saving just like every other import
 * path.
 *
 * On an invalid/corrupted QR code (AC3), scanning is paused and a clear error
 * is shown with an obvious "Escanear novamente" action that resumes the
 * camera — it never crashes or silently fails.
 */
export function ScanRecipeQrScreen({ navigation }: RootScreenProps<'ScanRecipeQr'>) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  // Scanning is paused (camera `active={false}`) while an error is shown or
  // right after a valid scan navigates away, so the same code isn't decoded
  // repeatedly while the camera stays mounted.
  const [scanningActive, setScanningActive] = useState(true);

  function handleBarcodeScanned({ data }: { data: string }) {
    if (!scanningActive) return;
    setScanningActive(false);

    const payload = parseRecipeQrPayload(data);
    if (!payload) {
      setError('Este QR code não é uma receita válida ou está corrompido.');
      return;
    }

    navigation.replace('NewRecipeForm', { importedDraft: compactPayloadToImportedDraft(payload) });
  }

  function handleScanAgain() {
    setError(null);
    setScanningActive(true);
  }

  return (
    <Screen>
      <HeaderBar title="Ler QR code" onBack={() => navigation.goBack()} />
      <View style={styles.content}>
        <Text style={styles.subtitle}>
          Aponte a câmera para o QR code de uma receita compartilhada. A leitura acontece no
          próprio aparelho — não é necessário estar conectado à internet.
        </Text>

        {!permission && <View style={styles.cameraBox} />}

        {permission && !permission.granted && (
          <View style={styles.permissionBox}>
            <Feather name="camera-off" size={28} color={colors.textTertiary} />
            <Text style={styles.permissionText}>
              Precisamos de acesso à câmera para ler o QR code da receita.
            </Text>
            <Button label="Permitir acesso à câmera" onPress={() => requestPermission()} />
          </View>
        )}

        {permission?.granted && (
          <View style={styles.cameraBox}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              active={scanningActive}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={scanningActive ? handleBarcodeScanned : undefined}
            />
            <View pointerEvents="none" style={styles.frame} />
          </View>
        )}

        {!!error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Button label="Escanear novamente" onPress={handleScanAgain} style={styles.retryButton} />
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, paddingHorizontal: spacing.l, paddingBottom: spacing.xl },
  subtitle: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: spacing.l },
  cameraBox: {
    flex: 1,
    borderRadius: radii.l,
    overflow: 'hidden',
    backgroundColor: colors.black,
    minHeight: 320,
  },
  frame: {
    position: 'absolute',
    top: '20%',
    left: '15%',
    right: '15%',
    bottom: '30%',
    borderWidth: 2,
    borderColor: colors.white,
    borderRadius: radii.m,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.l,
    minHeight: 320,
  },
  permissionText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: spacing.l,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.m,
    padding: spacing.l,
    marginTop: spacing.l,
  },
  errorText: { fontSize: 13, color: colors.danger, lineHeight: 19, marginBottom: spacing.m },
  retryButton: { marginTop: spacing.xs },
});
