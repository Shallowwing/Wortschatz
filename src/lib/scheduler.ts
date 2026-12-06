/** Spaced-repetition scheduling (FSRS) and the mastery rule. */
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs'
import { SKILLS, type SkillCard, type Skill } from './types'
import type { TypedResult } from './normalize'

export { Rating }

/** A word is mastered once every skill's interval is at least this many days. */
export const MASTERY_DAYS = 21

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }))

export function newSkillCards(wordId: number, listId: number, now: Date): SkillCard[] {
  // Stagger by a few ms so a new word's skills come up in order:
  // recognize → type → speak.
  return SKILLS.map((skill, i) => ({
    wordId,
    listId,
    skill,
    fsrs: { ...createEmptyCard(now), due: new Date(now.getTime() + i) },
  }))
}

export function review(card: Card, rating: Grade, now: Date): Card {
  return scheduler.next(card, now, rating).card
}

export function ratingForTyped(result: TypedResult): Grade {
  return result === 'correct' ? Rating.Good : result === 'almost' ? Rating.Hard : Rating.Again
}

export function isSkillMastered(card: Card): boolean {
  return card.state === State.Review && card.scheduled_days >= MASTERY_DAYS
}

export type WordStatus = 'new' | 'learning' | 'mastered'

export function wordStatus(cards: SkillCard[]): WordStatus {
  if (cards.length === 0) return 'new'
  const bySkill = new Map<Skill, SkillCard>(cards.map((c) => [c.skill, c]))
  const all = SKILLS.every((s) => {
    const c = bySkill.get(s)
    return c !== undefined && isSkillMastered(c.fsrs)
  })
  return all ? 'mastered' : 'learning'
}

/** "in 3 days", "in 10 min" — for showing when a card comes back. */
export function describeNextDue(due: Date, now: Date): string {
  const mins = Math.round((due.getTime() - now.getTime()) / 60000)
  if (mins < 1) return 'again in a moment'
  if (mins < 60) return `again in ${mins} min`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `again in ${hours} h`
  const days = Math.round(hours / 24)
  return `again in ${days} day${days === 1 ? '' : 's'}`
}
