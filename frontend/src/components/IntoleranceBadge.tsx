import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors, radii } from '../theme';

interface IntoleranceBadgeProps {
  style?: ViewStyle;
}

/** Status shown with a recipe's info when it contains something the viewer can't eat. */
export function IntoleranceBadge({ style }: IntoleranceBadgeProps) {
  return (
    <View style={[styles.badge, style]} accessibilityLabel="Status: intolerante — contém algo que você não pode comer">
      <Text style={styles.text}>Intolerante</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    // colors.danger (#9C3B34) at low opacity — a light, see-through red.
    backgroundColor: 'rgba(156, 59, 52, 0.12)',
    borderRadius: radii.s,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  text: { fontSize: 11, fontWeight: '600', color: colors.danger },
});
