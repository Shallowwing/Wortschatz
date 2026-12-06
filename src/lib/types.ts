import type { Card } from 'ts-fsrs'

export type Article = '' | 'der' | 'die' | 'das'
export type Skill = 'recognize' | 'type' | 'speak'
export const SKILLS: Skill[] = ['recognize', 'type', 'speak']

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
