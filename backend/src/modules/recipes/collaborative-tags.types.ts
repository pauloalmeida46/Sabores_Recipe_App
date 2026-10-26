/**
 * US-052 (RF91-92) — collaborative tags assigned by OTHER users to a recipe,
 * validated via reputation-weighted voting. See collaborative-tags.service.ts
 * for the reputation formula and visibility threshold.
 */
export interface CollaborativeTagVote {
  userId: string;
  createdAt: string;
}
