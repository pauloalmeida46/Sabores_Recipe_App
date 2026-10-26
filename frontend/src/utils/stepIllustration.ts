/**
 * ============================================================================
 * NOT AI IMAGE GENERATION — US-033 (RF59) placeholder.
 *
 * This project has no image-generation API/key available, and none is
 * fabricated here. Instead this is a small, REAL, deterministic categorizer:
 * it maps a step's text to one of a handful of generic cooking-action
 * categories via keyword matching, and the UI (see components/StepIllustration.tsx)
 * renders a correspondingly-themed icon card (using @expo/vector-icons'
 * Feather, already used everywhere in this app) instead of a generated
 * photo. This NEVER fails — unmatched text always falls back to the
 * 'generic' category — which honestly satisfies AC2 ("keep working if
 * generation fails") since there is no failure mode to begin with.
 *
 * Same honesty convention as recognize.service.ts's STUB/MOCK header on the
 * backend: this is explicitly an icon-based placeholder, not AI-generated
 * imagery. Swap this module for a real image-generation call if one becomes
 * available; nothing else needs to change (callers just render whatever
 * `getStepIllustrationMeta` returns).
 * ============================================================================
 */
import type { ComponentProps } from 'react';
import { Feather } from '@expo/vector-icons';

export type StepIllustrationCategory = 'bake' | 'chop' | 'mix' | 'boil' | 'generic';

type FeatherIconName = ComponentProps<typeof Feather>['name'];

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const CATEGORY_RULES: Array<{ category: StepIllustrationCategory; keywords: string[] }> = [
  { category: 'bake', keywords: ['forno', 'asse', 'assar', 'assado', 'gratine'] },
  { category: 'chop', keywords: ['corte', 'pique', 'fatie', 'rale', 'descasque', 'retalhe'] },
  { category: 'mix', keywords: ['mexa', 'bata', 'misture', 'incorpore', 'amasse'] },
  { category: 'boil', keywords: ['ferva', 'fervendo', 'cozinhe', 'cozinhar', 'refogue', 'frite'] },
];

const CATEGORY_META: Record<StepIllustrationCategory, { icon: FeatherIconName; label: string }> = {
  bake: { icon: 'sun', label: 'No forno' },
  chop: { icon: 'scissors', label: 'Corte' },
  mix: { icon: 'refresh-cw', label: 'Misture' },
  boil: { icon: 'droplet', label: 'Fogo / fervura' },
  generic: { icon: 'coffee', label: 'Preparo' },
};

/** Deterministic, always-succeeding keyword match — see module header. */
export function categorizeStep(stepText: string): StepIllustrationCategory {
  const normalized = normalize(stepText);
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((keyword) => normalized.includes(normalize(keyword)))) {
      return rule.category;
    }
  }
  return 'generic';
}

export function getStepIllustrationMeta(stepText: string): {
  category: StepIllustrationCategory;
  icon: FeatherIconName;
  label: string;
} {
  const category = categorizeStep(stepText);
  return { category, ...CATEGORY_META[category] };
}
