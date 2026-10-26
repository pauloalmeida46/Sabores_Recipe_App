import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, radii, spacing } from '../theme';
import { getStepIllustrationMeta } from '../utils/stepIllustration';

interface StepIllustrationProps {
  stepText: string;
  style?: ViewStyle;
  /** Use the guided-cooking dark "kitchen" theme tokens instead of the light theme. */
  dark?: boolean;
}

/**
 * US-033 (RF59) — icon-based placeholder shown INSTEAD OF a generated photo,
 * for a recipe that has none. See utils/stepIllustration.ts for the honesty
 * note: this is a deterministic keyword categorizer, not AI image
 * generation.
 */
export function StepIllustration({ stepText, style, dark = false }: StepIllustrationProps) {
  const { icon, label } = getStepIllustrationMeta(stepText);
  return (
    <View style={[styles.card, dark ? styles.cardDark : styles.cardLight, style]}>
      <Feather name={icon} size={56} color={dark ? colors.kitchenText : colors.textTertiary} />
      <Text style={[styles.label, dark ? styles.labelDark : styles.labelLight]}>{label}</Text>
      <Text style={[styles.caption, dark ? styles.captionDark : styles.captionLight]}>
        Ilustração por categoria — não é uma imagem gerada por IA
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.m,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.l,
  },
  cardLight: { backgroundColor: colors.placeholder },
  cardDark: { borderWidth: 1, borderColor: 'rgba(245,242,233,0.2)' },
  label: { fontSize: 14, fontWeight: '600', marginTop: spacing.m },
  labelLight: { color: colors.textSecondary },
  labelDark: { color: colors.kitchenText },
  caption: { fontSize: 11, marginTop: spacing.xs, textAlign: 'center' },
  captionLight: { color: colors.textTertiary },
  captionDark: { color: colors.kitchenTextSoft },
});
