import type { Card } from 'ts-fsrs'

export type Article = '' | 'der' | 'die' | 'das'
export type Skill = 'recognize' | 'type' | 'speak'
export const SKILLS: Skill[] = ['recognize', 'type', 'speak']

/** Word types ("parts of speech") a word can be tagged with. */
export const WORD_TYPES = [
  'noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction',
  'pronoun', 'article', 'number', 'interjection', 'phrase', 'particle',
] as const

export interface WordList {
  id?: number
  name: string
  createdAt: number
}

/** The learnable content of a word (what a CSV row holds). */
export interface WordInput {
  german: string
  article: Article
  plural: string
  meaning: string
  example: string
  notes: string
  /** Word type, e.g. "noun", "verb" (see WORD_TYPES). Optional: older data and user lists may lack it. */
  type?: string
  /** English translation of the example sentence. */
  exampleEn?: string
}

export interface Word extends WordInput {
  id?: number
  listId: number
  /** When the word was first shown ("meet the word"); undefined = not started. */
  introducedAt?: number
}

export interface SkillCard {
  id?: number
  wordId: number
  listId: number
  skill: Skill
  fsrs: Card
}

export interface ReviewLogEntry {
  id?: number
  cardId: number
  wordId: number
  skill: Skill
  rating: number
  at: number
  answer?: string
}

export interface Settings {
  activeListId?: number
  newPerDay: number
  voiceURI?: string
}

export const DEFAULT_SETTINGS: Settings = { newPerDay: 10 }
