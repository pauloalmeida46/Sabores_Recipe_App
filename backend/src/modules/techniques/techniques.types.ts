export interface Technique {
  id: string;
  name: string;
  description: string;
  /** See techniques.repository.ts's header comment — always null in this mock build. */
  videoUrl: string | null;
}
