import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Screen, HeaderBar, Placeholder, Badge } from '../components';
import { colors, radii, spacing, typography } from '../theme';
import { RootScreenProps } from '../navigation/types';
import { resolveImageUrl } from '../api/config';
import {
  addFeedComment,
  followUser,
  getFeed,
  getFeedComments,
  likeRecipe,
  listDiscoverableUsers,
  unfollowUser,
  unlikeRecipe,
  DiscoverableUser,
  FeedComment,
  FeedRecipeCard,
  FeedResult,
} from '../api/social';

function formatDayHeader(dateOnly: string): string {
  const parsed = new Date(`${dateOnly}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateOnly;
  return parsed.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
}

interface PersonRowProps {
  user: DiscoverableUser;
  busy: boolean;
  onToggle: () => void;
  onPressProfile: () => void;
}

/** Tapping the avatar/name (NOT the follow button) opens the public profile — viewing someone's recipes never requires following them first. */
function PersonRow({ user, busy, onToggle, onPressProfile }: PersonRowProps) {
  return (
    <View style={styles.personRow}>
      <Pressable style={styles.personMain} onPress={onPressProfile}>
        <View style={styles.personAvatar}>
          {user.avatarUrl ? (
            <Image source={{ uri: resolveImageUrl(user.avatarUrl) }} style={styles.personAvatarImage} resizeMode="cover" />
          ) : (
            <Feather name="user" size={18} color={colors.ink} />
          )}
        </View>
        <View style={styles.personInfo}>
          <Text style={styles.personName}>{user.name}</Text>
          <Text style={styles.personMeta}>
            {user.recipeCount} {user.recipeCount === 1 ? 'receita' : 'receitas'}
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onToggle}
        disabled={busy}
        style={[styles.followButton, user.isFollowing && styles.followButtonActive]}
      >
        {busy ? (
          <ActivityIndicator color={user.isFollowing ? colors.ink : colors.white} size="small" />
        ) : (
          <Text style={[styles.followButtonText, user.isFollowing && styles.followButtonTextActive]}>
            {user.isFollowing ? 'Seguindo' : 'Seguir'}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

/**
 * US-063 (RF109-110) — "Seguir usuários e receber novidades em feed". A
 * segmented "Feed" / "Pessoas" view: the feed is a day-grouped timeline of
 * recipes from followed accounts (AC2), with like + inline comments; the
 * empty state (nobody followed yet, AC3) shows concrete accounts to follow
 * instead of a blank screen — same list as the "Pessoas" discovery tab.
 *
 * The "novo" badge (`isNew`) is an in-app "new since last visit" indicator
 * ONLY — this app has no real push-notification infrastructure anywhere (see
 * the backend's social.service.ts#getFeed doc comment for the same honesty
 * note already used elsewhere in this project, e.g. pantry-insights.service.ts).
 */
export function FeedScreen({ navigation }: RootScreenProps<'Feed'>) {
  const [tab, setTab] = useState<'feed' | 'people'>('feed');

  const [feed, setFeed] = useState<FeedResult | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [people, setPeople] = useState<DiscoverableUser[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);

  const [followBusyId, setFollowBusyId] = useState<string | null>(null);

  const [commentsOpenFor, setCommentsOpenFor] = useState<string | null>(null);
  const [commentsByRecipe, setCommentsByRecipe] = useState<Record<string, FeedComment[]>>({});
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentPosting, setCommentPosting] = useState(false);

  const loadFeed = useCallback(() => {
    setFeedLoading(true);
    setFeedError(null);
    getFeed()
      .then(setFeed)
      .catch((err) => {
        setFeed(null);
        setFeedError(err instanceof Error ? err.message : 'Não foi possível carregar o feed.');
      })
      .finally(() => setFeedLoading(false));
  }, []);

  const loadPeople = useCallback(() => {
    setPeopleLoading(true);
    listDiscoverableUsers()
      .then(setPeople)
      .catch(() => setPeople([]))
      .finally(() => setPeopleLoading(false));
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      loadFeed();
      loadPeople();
    });
    return unsubscribe;
  }, [navigation, loadFeed, loadPeople]);

  async function handleToggleFollow(user: DiscoverableUser) {
    setFollowBusyId(user.id);
    try {
      if (user.isFollowing) await unfollowUser(user.id);
      else await followUser(user.id);
      setPeople((prev) => prev.map((p) => (p.id === user.id ? { ...p, isFollowing: !p.isFollowing } : p)));
      loadFeed();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível atualizar.');
    } finally {
      setFollowBusyId(null);
    }
  }

  function updateRecipeInFeed(recipeId: string, patch: Partial<FeedRecipeCard>) {
    setFeed((prev) =>
      prev
        ? {
            ...prev,
            days: prev.days.map((day) => ({
              ...day,
              recipes: day.recipes.map((r) => (r.id === recipeId ? { ...r, ...patch } : r)),
            })),
          }
        : prev
    );
  }

  async function handleToggleLike(recipe: FeedRecipeCard) {
    const nextLike = !recipe.myLike;
    updateRecipeInFeed(recipe.id, { myLike: nextLike, likeCount: recipe.likeCount + (nextLike ? 1 : -1) });
    try {
      if (nextLike) await likeRecipe(recipe.id);
      else await unlikeRecipe(recipe.id);
    } catch (err) {
      updateRecipeInFeed(recipe.id, { myLike: recipe.myLike, likeCount: recipe.likeCount });
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível curtir a receita.');
    }
  }

  function handleToggleComments(recipeId: string) {
    if (commentsOpenFor === recipeId) {
      setCommentsOpenFor(null);
      return;
    }
    setCommentsOpenFor(recipeId);
    setCommentDraft('');
    if (!commentsByRecipe[recipeId]) {
      setCommentsLoading(true);
      getFeedComments(recipeId)
        .then((comments) => setCommentsByRecipe((prev) => ({ ...prev, [recipeId]: comments })))
        .catch(() => undefined)
        .finally(() => setCommentsLoading(false));
    }
  }

  async function handlePostComment(recipeId: string) {
    const text = commentDraft.trim();
    if (!text) return;
    setCommentPosting(true);
    try {
      const comment = await addFeedComment(recipeId, text);
      setCommentsByRecipe((prev) => ({ ...prev, [recipeId]: [...(prev[recipeId] ?? []), comment] }));
      setCommentDraft('');
      updateRecipeInFeed(recipeId, {
        commentCount: (feed?.days.flatMap((d) => d.recipes).find((r) => r.id === recipeId)?.commentCount ?? 0) + 1,
      });
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível comentar.');
    } finally {
      setCommentPosting(false);
    }
  }

  function renderRecipeCard(recipe: FeedRecipeCard) {
    return (
      <View key={recipe.id} style={styles.card}>
        <Pressable
          style={styles.cardMain}
          onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id })}
        >
          <Placeholder glyph={recipe.glyph} imageUrl={recipe.imageUrl} rounded style={styles.cardThumb} />
          <View style={styles.cardBody}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardAuthor} numberOfLines={1}>
                {recipe.authorName}
              </Text>
              {recipe.isNew && <Badge label="novo" tone="solid" />}
            </View>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {recipe.title}
            </Text>
            <Text style={styles.cardMeta}>
              {recipe.cuisine} · {recipe.totalTimeMin} min · {recipe.difficulty}
            </Text>
          </View>
        </Pressable>

        <View style={styles.cardActionsRow}>
          <Pressable onPress={() => handleToggleLike(recipe)} style={styles.cardActionButton} hitSlop={8}>
            <Ionicons
              name={recipe.myLike ? 'heart' : 'heart-outline'}
              size={17}
              color={recipe.myLike ? colors.danger : colors.ink}
            />
            <Text style={styles.cardActionText}>{recipe.likeCount}</Text>
          </Pressable>
          <Pressable onPress={() => handleToggleComments(recipe.id)} style={styles.cardActionButton} hitSlop={8}>
            <Feather name="message-circle" size={16} color={colors.ink} />
            <Text style={styles.cardActionText}>{recipe.commentCount}</Text>
          </Pressable>
        </View>

        {commentsOpenFor === recipe.id && (
          <View style={styles.commentsBox}>
            {commentsLoading && <ActivityIndicator color={colors.ink} style={styles.commentsSpinner} />}
            {!commentsLoading && (commentsByRecipe[recipe.id] ?? []).length === 0 && (
              <Text style={styles.commentsEmpty}>Seja a primeira pessoa a comentar.</Text>
            )}
            {(commentsByRecipe[recipe.id] ?? []).map((c) => (
              <View key={c.id} style={styles.commentRow}>
                <Text style={styles.commentAuthor}>{c.userName}</Text>
                <Text style={styles.commentText}>{c.text}</Text>
              </View>
            ))}
            <View style={styles.commentInputRow}>
              <TextInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder="Escreva um comentário..."
                placeholderTextColor={colors.textTertiary}
                style={styles.commentInput}
              />
              <Pressable
                onPress={() => handlePostComment(recipe.id)}
                disabled={commentPosting || !commentDraft.trim()}
                style={styles.commentSend}
              >
                {commentPosting ? (
                  <ActivityIndicator color={colors.ink} size="small" />
                ) : (
                  <Feather name="send" size={16} color={colors.ink} />
                )}
              </Pressable>
            </View>
          </View>
        )}
      </View>
    );
  }

  return (
    <Screen>
      <HeaderBar title="Feed" onBack={() => navigation.goBack()} />

      <View style={styles.segmented}>
        <Pressable onPress={() => setTab('feed')} style={[styles.segment, tab === 'feed' && styles.segmentActive]}>
          <Text style={[styles.segmentText, tab === 'feed' && styles.segmentTextActive]}>Feed</Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('people')}
          style={[styles.segment, tab === 'people' && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, tab === 'people' && styles.segmentTextActive]}>Pessoas</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {tab === 'feed' && (
          <>
            {feedLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
            {!feedLoading && feedError && (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>{feedError}</Text>
              </View>
            )}
            {!feedLoading && !feedError && feed && feed.days.length === 0 && (
              <View>
                <Text style={typography.cardTitleSmall}>Você ainda não segue ninguém</Text>
                <Text style={[styles.infoText, styles.emptySubtitle]}>
                  Siga outras contas para ver as receitas delas aqui, agrupadas por dia.
                </Text>
                {(feed.suggestions ?? []).map((u) => (
                  <PersonRow
                    key={u.id}
                    user={u}
                    busy={followBusyId === u.id}
                    onToggle={() => handleToggleFollow(u)}
                    onPressProfile={() => navigation.navigate('UserProfile', { userId: u.id })}
                  />
                ))}
              </View>
            )}
            {!feedLoading &&
              !feedError &&
              feed &&
              feed.days.map((day) => (
                <View key={day.date} style={styles.daySection}>
                  <Text style={styles.dayHeader}>{formatDayHeader(day.date)}</Text>
                  {day.recipes.map(renderRecipeCard)}
                </View>
              ))}
          </>
        )}

        {tab === 'people' && (
          <>
            <Text style={[styles.infoText, styles.emptySubtitle]}>
              Siga outras contas para receber as receitas delas no seu feed.
            </Text>
            {peopleLoading && <ActivityIndicator color={colors.ink} style={styles.spinner} />}
            {!peopleLoading && people.length === 0 && (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>Nenhuma outra conta cadastrada ainda.</Text>
              </View>
            )}
            {!peopleLoading &&
              people.map((u) => (
                <PersonRow
                  key={u.id}
                  user={u}
                  busy={followBusyId === u.id}
                  onToggle={() => handleToggleFollow(u)}
                  onPressProfile={() => navigation.navigate('UserProfile', { userId: u.id })}
                />
              ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  segmented: { flexDirection: 'row', gap: spacing.s, paddingHorizontal: spacing.l, marginBottom: spacing.m },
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
  content: { paddingHorizontal: spacing.l, paddingBottom: spacing.xxxl },
  spinner: { marginVertical: spacing.xxl },
  infoBox: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.l,
  },
  infoText: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  emptySubtitle: { marginTop: spacing.s, marginBottom: spacing.l },
  daySection: { marginBottom: spacing.xl },
  dayHeader: {
    fontSize: 12,
    letterSpacing: 0.5,
    fontWeight: '600',
    color: colors.textTertiary,
    textTransform: 'uppercase',
    marginBottom: spacing.m,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.m,
    padding: spacing.m,
    marginBottom: spacing.m,
  },
  cardMain: { flexDirection: 'row', gap: spacing.m },
  cardThumb: { width: 64, height: 64, borderRadius: radii.s },
  cardBody: { flex: 1 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s },
  cardAuthor: { fontSize: 12, color: colors.textSecondary, flexShrink: 1 },
  cardTitle: { fontSize: 15, fontWeight: '600', color: colors.ink, marginTop: 2 },
  cardMeta: { fontSize: 12, color: colors.textTertiary, marginTop: 4 },
  cardActionsRow: {
    flexDirection: 'row',
    gap: spacing.l,
    marginTop: spacing.m,
    paddingTop: spacing.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  cardActionButton: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardActionText: { fontSize: 13, color: colors.ink },
  commentsBox: { marginTop: spacing.m, paddingTop: spacing.m, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
  commentsSpinner: { marginVertical: spacing.s },
  commentsEmpty: { fontSize: 12, color: colors.textTertiary, marginBottom: spacing.s },
  commentRow: { marginBottom: spacing.s },
  commentAuthor: { fontSize: 12, fontWeight: '600', color: colors.ink },
  commentText: { fontSize: 13, color: colors.textSecondary, marginTop: 1 },
  commentInputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginTop: spacing.xs },
  commentInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.s,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.s,
    fontSize: 13,
    color: colors.ink,
  },
  commentSend: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    gap: spacing.m,
  },
  personMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  personAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  personAvatarImage: { width: 40, height: 40 },
  personInfo: { flex: 1 },
  personName: { fontSize: 14, fontWeight: '600', color: colors.ink },
  personMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  followButton: {
    minWidth: 92,
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.s,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followButtonActive: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.borderStrong },
  followButtonText: { fontSize: 13, fontWeight: '600', color: colors.white },
  followButtonTextActive: { color: colors.ink },
});
