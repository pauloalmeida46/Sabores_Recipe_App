export type AssistantIntent = 'pantry_status' | 'recipe_suggestion';

export interface AssistantQueryResult {
  intent: AssistantIntent;
  /** Short, natural-language-ish sentence meant to be read aloud by a voice assistant. */
  response: string;
}
