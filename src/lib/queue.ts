/** Decides what to show next in a study session. Pure, so it is easy to test. */
import type { SkillCard, Word } from './types'

/** Cards due within this window are shown early rather than ending the session. */
export const LEARN_AHEAD_MS = 15 * 60 * 1000

export type NextItem =
  | { kind: 'review'; card: SkillCard }
  | { kind: 'meet'; word: Word }
  | { kind: 'done'; nextDue?: Date }

export function startOfDay(now: Date): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function newWordsLeftToday(words: Word[], newPerDay: number, now: Date): number {
  const today = startOfDay(now)
  const introducedToday = words.filter((w) => w.introducedAt !== undefined && w.introducedAt >= today).length
  return Math.max(0, newPerDay - introducedToday)
}

/**
 * Order: cards already due (oldest first) → one new word → cards coming due in the next
 * few minutes (learning steps) → done.
 */
export function pickNext(args: {
  cards: SkillCard[]
  words: Word[]
  newPerDay: number
  now: Date
}): NextItem {
  const { cards, words, newPerDay, now } = args
  const t = now.getTime()
  const byDue = [...cards].sort((a, b) => a.fsrs.due.getTime() - b.fsrs.due.getTime())

  const due = byDue.find((c) => c.fsrs.due.getTime() <= t)
  if (due) return { kind: 'review', card: due }

  if (newWordsLeftToday(words, newPerDay, now) > 0) {
    // Keep the list's order (the Goethe list is alphabetical; a user list keeps its own order).
    const next = words.find((w) => w.introducedAt === undefined)
    if (next) return { kind: 'meet', word: next }
  }

  const soon = byDue.find((c) => c.fsrs.due.getTime() <= t + LEARN_AHEAD_MS)
  if (soon) return { kind: 'review', card: soon }

  return { kind: 'done', nextDue: byDue[0]?.fsrs.due }
}

export function countDue(cards: SkillCard[], now: Date): number {
  const t = now.getTime()
  return cards.filter((c) => c.fsrs.due.getTime() <= t).length
}

/** Steps a new word adds to a session: the "meet" card plus its three skill cards. */
export const STEPS_PER_NEW_WORD = 4

/**
 * Rough count of the steps left in this session: cards due within the learn-ahead window,
 * plus the new words still to be introduced today. Cards answered wrong come back, so the
 * real number can grow as you go.
 */
export function estimateRemaining(args: { cards: SkillCard[]; words: Word[]; newPerDay: number; now: Date }): number {
  const { cards, words, newPerDay, now } = args
  const horizon = now.getTime() + LEARN_AHEAD_MS
  const reviews = cards.filter((c) => c.fsrs.due.getTime() <= horizon).length
  const unseen = words.filter((w) => w.introducedAt === undefined).length
  const newWords = Math.min(unseen, newWordsLeftToday(words, newPerDay, now))
  return reviews + newWords * STEPS_PER_NEW_WORD
}
