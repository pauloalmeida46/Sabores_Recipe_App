import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Screen, Button, IconCircleButton } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { TabScreenProps } from '../navigation/types';
import { useSession } from '../state/SessionContext';
import { resolveImageUrl } from '../api/config';
import {
  getProfile,
  patchProfile,
  setBlockedAllergens,
  setRestrictionActive,
  EquipmentItem,
  Profile,
  Restriction,
  SkillLevel,
} from '../api/profile';
import { ALLERGENS, AllergenKey, canonicalAllergenKey } from '../utils/allergens';

const SKILL_LEVELS: SkillLevel[] = ['Iniciante', 'Intermediário', 'Avançado'];

export function ProfileScreen({ navigation }: TabScreenProps<'Profile'>) {
  const { logout } = useSession();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [skill, setSkill] = useState<SkillLevel>('Iniciante');
  const [equipmentActive, setEquipmentActive] = useState<Set<string>>(new Set());
  // US-051 (RF90) — simple, optional attributes feeding the social-recommendation
  // similarity heuristic (see utils/socialRecommendations.ts); kept as free text
  // here and parsed/trimmed on save.
  const [age, setAge] = useState('');
  const [region, setRegion] = useState('');
  // US-024 (RF59) — optional; kept as free text like age/region, parsed on save.
  const [heightCm, setHeightCm] = useState('');
  const [currentWeightKg, setCurrentWeightKg] = useState('');
  const [goalWeightKg, setGoalWeightKg] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [allergenSaving, setAllergenSaving] = useState<AllergenKey | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getProfile()
      .then((data) => {
        setProfile(data);
        setSkill(data.skillLevel);
        setEquipmentActive(new Set(data.equipment.filter((e) => e.active).map((e) => e.id)));
        setAge(data.age != null ? String(data.age) : '');
        setRegion(data.region ?? '');
        setHeightCm(data.heightCm != null ? String(data.heightCm) : '');
        setCurrentWeightKg(data.currentWeightKg != null ? String(data.currentWeightKg) : '');
        setGoalWeightKg(data.goalWeightKg != null ? String(data.goalWeightKg) : '');
      })
      .catch((err) => {
        setProfile(null);
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o perfil.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  const toggleEquipment = (id: string) => {
    setEquipmentActive((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  async function handleToggleRestriction(restriction: Restriction) {
    if (!profile) return;
    const nextActive = !restriction.active;
    try {
      const updated = await setRestrictionActive(restriction.id, nextActive);
      setProfile({
        ...profile,
        restrictions: profile.restrictions.map((r) => (r.id === updated.id ? updated : r)),
      });
    } catch (err) {
      Alert.alert(
        'Erro',
        err instanceof Error ? err.message : 'Não foi possível atualizar a restrição.'
      );
    }
  }

  /** "Não posso comer": toggles one allergen and saves the whole list. */
  async function handleToggleAllergen(key: AllergenKey) {
    if (!profile || allergenSaving) return;
    const next = new Set(blockedAllergens);
    next.has(key) ? next.delete(key) : next.add(key);
    setAllergenSaving(key);
    try {
      setProfile(await setBlockedAllergens(Array.from(next)));
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível atualizar a lista.');
    } finally {
      setAllergenSaving(null);
    }
  }

  async function handleSave() {
    if (!profile) return;
    setSaving(true);
    setSaveError(null);
    try {
      const equipment: EquipmentItem[] = profile.equipment.map((e) => ({
        ...e,
        active: equipmentActive.has(e.id),
      }));
      const parsedAge = parseInt(age, 10);
      const parsedHeight = parseFloat(heightCm);
      const parsedCurrentWeight = parseFloat(currentWeightKg);
      const parsedGoalWeight = parseFloat(goalWeightKg);
      const updated = await patchProfile({
        skillLevel: skill,
        equipment,
        age: Number.isFinite(parsedAge) && parsedAge > 0 ? parsedAge : undefined,
        region: region.trim() || undefined,
        heightCm: Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : undefined,
        currentWeightKg: Number.isFinite(parsedCurrentWeight) && parsedCurrentWeight > 0 ? parsedCurrentWeight : undefined,
        goalWeightKg: Number.isFinite(parsedGoalWeight) && parsedGoalWeight > 0 ? parsedGoalWeight : undefined,
      });
      setProfile(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Não foi possível salvar as alterações.');
    } finally {
      setSaving(false);
    }
  }

  // Allergens from the fixed list that an active restriction blocks.
  const blockedAllergens = useMemo(() => {
    const keys = (profile?.restrictions ?? [])
      .filter((r) => r.active && r.allergenKey)
      .map((r) => canonicalAllergenKey(r.allergenKey as string))
      .filter((key): key is AllergenKey => !!key);
    return new Set(keys);
  }, [profile]);

  // Older restrictions not tied to the fixed list (e.g. a custom "nozes")
  // stay visible so they can still be switched off.
  const otherRestrictions = useMemo(
    () => (profile?.restrictions ?? []).filter((r) => !r.allergenKey || !canonicalAllergenKey(r.allergenKey)),
    [profile]
  );

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}

        {!loading && error && (
          <View style={styles.infoBox}>
            <Text style={styles.infoText}>{error}</Text>
          </View>
        )}

        {!loading && !error && profile && (
          <>
            <View style={styles.headerRow}>
              <IconCircleButton size={64} style={styles.avatarClip}>
                {profile.avatarUrl ? (
                  <Image
                    source={{ uri: resolveImageUrl(profile.avatarUrl) }}
                    style={styles.avatarImage}
                    resizeMode="cover"
                  />
                ) : (
                  <Feather name="user" size={26} color={colors.ink} />
                )}
              </IconCircleButton>
              <View style={styles.headerText}>
                <Text style={typography.cardTitle}>{profile.name}</Text>
                {/* "Editar perfil" era só texto decorativo — editar já acontece ao mudar os campos abaixo e tocar em "Salvar alterações". */}
                <Text style={styles.followerCountText}>
                  {profile.followerCount} {profile.followerCount === 1 ? 'seguidor' : 'seguidores'}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionLabel}>NÃO POSSO COMER</Text>
            <Text style={styles.sectionHint}>
              Toque para marcar. Receitas com esses itens ficam ocultas, e as que não informam ficam como
              "não verificadas".
            </Text>
            <View style={styles.wrap}>
              {ALLERGENS.map((a) => {
                const active = blockedAllergens.has(a.key);
                return (
                  <Pressable
                    key={a.key}
                    onPress={() => handleToggleAllergen(a.key)}
                    disabled={!!allergenSaving}
                    style={[styles.pill, active && styles.pillActive]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: active }}
                  >
                    {allergenSaving === a.key ? (
                      <ActivityIndicator color={active ? colors.white : colors.ink} />
                    ) : (
                      <Text style={[styles.pillText, active && styles.pillTextActive]}>
                        {active ? '✕ ' : ''}
                        {a.label}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
            {otherRestrictions.length > 0 && (
              <>
                <Text style={[styles.sectionHint, styles.otherHint]}>Outras restrições:</Text>
                <View style={styles.wrap}>
                  {otherRestrictions.map((r) => (
                    <Pressable
                      key={r.id}
                      onPress={() => handleToggleRestriction(r)}
                      style={[styles.pill, r.active && styles.pillActive]}
                    >
                      <Text style={[styles.pillText, r.active && styles.pillTextActive]}>{r.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* US-051 — only used to find recipes well-rated by similarly-profiled users (see HomeScreen's "Recomendado por quem é como você"); both optional. */}
            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>SOBRE VOCÊ</Text>
            <Text style={styles.sectionHint}>
              Opcional — usado só para sugerir receitas bem avaliadas por usuários com perfil parecido com o seu.
            </Text>
            <View style={styles.aboutRow}>
              <View style={styles.aboutField}>
                <Text style={styles.aboutFieldLabel}>Idade</Text>
                <TextInput
                  value={age}
                  onChangeText={(value) => setAge(value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="ex: 29"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="number-pad"
                  style={styles.aboutInput}
                />
              </View>
              <View style={styles.aboutField}>
                <Text style={styles.aboutFieldLabel}>Região</Text>
                <TextInput
                  value={region}
                  onChangeText={setRegion}
                  placeholder="ex: Sudeste"
                  placeholderTextColor={colors.textTertiary}
                  style={styles.aboutInput}
                />
              </View>
            </View>

            {/* US-024 (RF59) — all three optional; with every field set, the
                diet-plan generator (US-023) nudges portions/frequency toward
                the weight goal (see plan-generate-diet.service.ts). Leaving
                any blank keeps diet-plan generation exactly as before. */}
            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>META DE PESO E IMC</Text>
            <Text style={styles.sectionHint}>
              Opcional — preenchendo os três campos, o plano de dieta (aba Plan) passa a ajustar porções conforme seu
              progresso em relação à meta.
            </Text>
            <View style={styles.aboutRow}>
              <View style={styles.aboutField}>
                <Text style={styles.aboutFieldLabel}>Altura (cm)</Text>
                <TextInput
                  value={heightCm}
                  onChangeText={(value) => setHeightCm(value.replace(/[^0-9.]/g, ''))}
                  placeholder="ex: 170"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="decimal-pad"
                  style={styles.aboutInput}
                />
              </View>
              <View style={styles.aboutField}>
                <Text style={styles.aboutFieldLabel}>Peso atual (kg)</Text>
                <TextInput
                  value={currentWeightKg}
                  onChangeText={(value) => setCurrentWeightKg(value.replace(/[^0-9.]/g, ''))}
                  placeholder="ex: 70"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="decimal-pad"
                  style={styles.aboutInput}
                />
              </View>
              <View style={styles.aboutField}>
                <Text style={styles.aboutFieldLabel}>Peso-meta (kg)</Text>
                <TextInput
                  value={goalWeightKg}
                  onChangeText={(value) => setGoalWeightKg(value.replace(/[^0-9.]/g, ''))}
                  placeholder="ex: 65"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="decimal-pad"
                  style={styles.aboutInput}
                />
              </View>
            </View>
            {profile.bmi != null && (
              <Text style={styles.sectionHint}>IMC atual: {profile.bmi}</Text>
            )}

            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>NÍVEL DE HABILIDADE</Text>
            <View style={styles.segmented}>
              {SKILL_LEVELS.map((level) => {
                const active = skill === level;
                return (
                  <Pressable
                    key={level}
                    onPress={() => setSkill(level)}
                    style={[styles.segment, active && styles.segmentActive]}
                  >
                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                      {level}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>EQUIPAMENTOS DISPONÍVEIS</Text>
            <View style={styles.wrap}>
              {profile.equipment.map((e) => {
                const active = equipmentActive.has(e.id);
                return (
                  <Pressable
                    key={e.id}
                    onPress={() => toggleEquipment(e.id)}
                    style={[styles.pill, active && styles.pillActive]}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>{e.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>ATIVIDADE</Text>
            <Pressable style={styles.linkRow} onPress={() => navigation.navigate('CookHistory')}>
              <View style={styles.linkRowText}>
                <Feather name="clock" size={16} color={colors.ink} />
                <Text style={styles.linkRowLabel}>Histórico de receitas preparadas</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>
            {/* US-063 — "Seguir usuários e receber novidades em feed". */}
            <Pressable style={styles.linkRow} onPress={() => navigation.navigate('Feed')}>
              <View style={styles.linkRowText}>
                <Feather name="users" size={16} color={colors.ink} />
                <Text style={styles.linkRowLabel}>Feed de receitas e comunidade</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>
            {/* US-065/066 — "Backup e nuvem": backup automático + exportar/importar backup criptografado. */}
            <Pressable style={styles.linkRow} onPress={() => navigation.navigate('Backup')}>
              <View style={styles.linkRowText}>
                <Feather name="cloud" size={16} color={colors.ink} />
                <Text style={styles.linkRowLabel}>Backup e nuvem</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>
            <Text style={[styles.sectionLabel, styles.sectionSpacing]}>PREFERÊNCIAS</Text>
            <View style={styles.prefRow}>
              <Text style={styles.prefLabel}>Notificações de validade</Text>
              <Text style={styles.prefValue}>{profile.preferences.expiryNoticeDays} dias antes</Text>
            </View>
            <View style={styles.prefRow}>
              <Text style={styles.prefLabel}>Sincronizar entre dispositivos</Text>
              <Text style={styles.prefValue}>
                {profile.preferences.syncDevices ? 'Ativado' : 'Desativado'}
              </Text>
            </View>
            <View style={[styles.prefRow, styles.prefRowLast]}>
              <Text style={styles.prefLabel}>Backup automático</Text>
              <Text style={styles.prefValue}>{profile.preferences.autoBackup}</Text>
            </View>

            {!!saveError && <Text style={styles.submitError}>{saveError}</Text>}
            <Button
              label="Salvar alterações"
              onPress={handleSave}
              loading={saving}
              disabled={saving}
              style={styles.save}
            />

            <Pressable style={styles.logout} onPress={() => logout()}>
              <Feather name="log-out" size={16} color={colors.textSecondary} />
              <Text style={styles.logoutText}>Sair da conta</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  spinner: { marginVertical: spacing.xxxl },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
  },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.s,
    marginBottom: spacing.xxl,
  },
  headerText: { marginLeft: spacing.l },
  followerCountText: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  avatarClip: { overflow: 'hidden' },
  avatarImage: { width: 64, height: 64 },
  sectionLabel: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: colors.textTertiary,
    marginBottom: spacing.s,
  },
  sectionHint: {
    fontSize: 12,
    color: colors.textTertiary,
    marginBottom: spacing.m,
  },
  sectionSpacing: { marginTop: spacing.xl },
  aboutRow: { flexDirection: 'row', gap: spacing.m },
  aboutField: { flex: 1 },
  aboutFieldLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: spacing.xs },
  aboutInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    fontSize: 14,
    color: colors.ink,
  },
  otherHint: { marginTop: spacing.m, marginBottom: spacing.s },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  pill: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
  },
  pillActive: { backgroundColor: colors.black, borderColor: colors.black },
  pillText: { fontSize: 14, color: colors.ink },
  pillTextActive: { color: colors.white },
  segmented: { flexDirection: 'row', gap: spacing.s },
  segment: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingVertical: spacing.m,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: colors.black, borderColor: colors.black },
  segmentText: { fontSize: 14, color: colors.ink },
  segmentTextActive: { color: colors.white },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  linkRowText: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  linkRowLabel: { fontSize: 15, color: colors.ink },
  prefRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  prefRowLast: { borderBottomWidth: 0 },
  prefLabel: { fontSize: 15, color: colors.ink },
  prefValue: { fontSize: 14, color: colors.textSecondary },
  save: { marginTop: spacing.xl },
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s,
    marginTop: spacing.xl,
    paddingVertical: spacing.m,
  },
  logoutText: { fontSize: 14, color: colors.textSecondary },
  submitError: {
    fontSize: 12,
    color: colors.danger,
    marginBottom: spacing.l,
    textAlign: 'center',
  },
});
