import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { Screen, HeaderBar } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { importRecipeFromText } from '../api/recipes';

type OptionKey = 'manual' | 'photo' | 'import' | 'qr';

const OPTIONS: {
  key: OptionKey;
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle: string;
}[] = [
  { key: 'manual', icon: 'home', title: 'Digitar manualmente', subtitle: 'Editor estruturado, passo a passo' },
  { key: 'photo', icon: 'camera', title: 'Fotografar receita', subtitle: 'Livro, embalagem ou anotação' },
  {
    key: 'import',
    icon: 'link',
    title: 'Importar de um link ou arquivo',
    subtitle: 'Cole a URL ou envie um arquivo .txt',
  },
  {
    // US-062 — grouped here (rather than a new tab/RecipesScreen entry) since
    // this is just another way of starting a new recipe, same family as the
    // other three options above.
    key: 'qr',
    icon: 'maximize',
    title: 'Ler QR code',
    subtitle: 'Importe uma receita compartilhada por QR code, mesmo sem internet',
  },
];

export function NewRecipeChooseScreen({ navigation }: RootScreenProps<'NewRecipeChoose'>) {
  // US-008 — on-device OCR (ML Kit) reads the photo, then the extracted text
  // goes through the SAME heuristic parser as US-009's text import
  // (`/recipes/import/text`) — there is no separate "image recognition"
  // backend endpoint, the parser doesn't care where its input text came
  // from. ML Kit is a native module, so this step doesn't work in Expo Go
  // (only in a real build) — handled explicitly below, not left to crash.
  const [processingPhoto, setProcessingPhoto] = useState(false);

  async function extractFromPhoto(photoUri: string) {
    setProcessingPhoto(true);
    try {
      let ocrText: string;
      try {
        const result = await TextRecognition.recognize(photoUri);
        ocrText = result.text;
      } catch {
        Alert.alert(
          'Recurso indisponível neste modo',
          'A leitura de texto na foto só funciona num app instalado (build) — não funciona no Expo Go. ' +
            'Você pode continuar e preencher a receita manualmente com a foto já anexada.'
        );
        navigation.navigate('NewRecipeForm', { photoUri });
        return;
      }

      if (!ocrText.trim()) {
        Alert.alert(
          'Nenhum texto encontrado',
          'Não conseguimos identificar texto nessa foto. Tente outra foto mais nítida, ou preencha manualmente.'
        );
        navigation.navigate('NewRecipeForm', { photoUri });
        return;
      }

      try {
        const draft = await importRecipeFromText(ocrText);
        navigation.navigate('NewRecipeForm', { photoUri, importedDraft: draft });
      } catch (err) {
        Alert.alert(
          'Não foi possível organizar os dados',
          err instanceof Error ? err.message : 'Tente outra foto, ou preencha manualmente.'
        );
        navigation.navigate('NewRecipeForm', { photoUri });
      }
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function openCamera() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permissão necessária', 'Precisamos de acesso à câmera para fotografar a receita.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    await extractFromPhoto(result.assets[0].uri);
  }

  async function openLibrary() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permissão necessária',
        'Precisamos de acesso às suas fotos para escolher a imagem da receita.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    await extractFromPhoto(result.assets[0].uri);
  }

  function handlePhotoOption() {
    Alert.alert('Fotografar receita', 'Como você quer adicionar a foto?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Tirar foto', onPress: () => openCamera() },
      { text: 'Escolher da galeria', onPress: () => openLibrary() },
    ]);
  }

  function handleOptionPress(key: OptionKey) {
    if (processingPhoto) return;
    if (key === 'manual') {
      navigation.navigate('NewRecipeForm');
    } else if (key === 'photo') {
      handlePhotoOption();
    } else if (key === 'import') {
      navigation.navigate('ImportRecipe');
    } else {
      navigation.navigate('ScanRecipeQr');
    }
  }

  return (
    <Screen>
      <HeaderBar title="Nova Receita" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.subtitle}>Como você quer cadastrar sua receita?</Text>

        {processingPhoto && (
          <View style={styles.processingBox}>
            <ActivityIndicator color={colors.ink} />
            <Text style={styles.processingText}>Lendo o texto da foto…</Text>
          </View>
        )}

        {OPTIONS.map((option) => (
          <Pressable
            key={option.key}
            style={[styles.card, processingPhoto && styles.cardDisabled]}
            onPress={() => handleOptionPress(option.key)}
            disabled={processingPhoto}
          >
            <View style={styles.iconCircle}>
              <Feather name={option.icon} size={20} color={colors.ink} />
            </View>
            <View style={styles.cardText}>
              <Text style={styles.cardTitle}>{option.title}</Text>
              <Text style={styles.cardSubtitle}>{option.subtitle}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textTertiary} />
          </Pressable>
        ))}

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Em qualquer um dos três caminhos, você revisa os dados extraídos antes de salvar — e
            recebe um aviso se a receita parecer duplicada de outra já cadastrada.
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  subtitle: { fontSize: 15, color: colors.textSecondary, marginBottom: spacing.xl },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.l,
    marginBottom: spacing.l,
  },
  cardDisabled: { opacity: 0.5 },
  processingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.m,
    padding: spacing.l,
    marginBottom: spacing.l,
    gap: spacing.s,
  },
  processingText: { fontSize: 13, color: colors.textSecondary },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.l,
  },
  cardText: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '600', color: colors.ink },
  cardSubtitle: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
    marginTop: spacing.m,
  },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
});
