import { describe, expect, it } from 'vitest'
import { estimateRemaining, LEARN_AHEAD_MS, newWordsLeftToday, pickNext } from './queue'
import { newSkillCards } from './scheduler'
import type { SkillCard, Word } from './types'

const now = new Date('2026-12-07T09:00:00')

function word(id: number, introducedAt?: number): Word {
  return { id, listId: 1, german: `W${id}`, article: '', plural: '', meaning: `m${id}`, example: '', notes: '', introducedAt }
}

function cardDue(wordId: number, due: Date): SkillCard {
  const [c] = newSkillCards(wordId, 1, due)
  return { ...c, fsrs: { ...c.fsrs, due } }
}

describe('newWordsLeftToday', () => {
  it('counts only words introduced since midnight', () => {
    const yesterday = new Date('2026-12-06T20:00:00').getTime()
    const today = new Date('2026-12-07T08:00:00').getTime()
    const words = [word(1, yesterday), word(2, today), word(3, today), word(4)]
    expect(newWordsLeftToday(words, 10, now)).toBe(8)
    expect(newWordsLeftToday(words, 2, now)).toBe(0)
  })
})

describe('pickNext', () => {
  it('shows due reviews first, oldest first', () => {
    const older = cardDue(1, new Date('2026-12-06T09:00:00'))
    const newer = cardDue(2, new Date('2026-12-07T08:00:00'))
    const next = pickNext({ cards: [newer, older], words: [word(1, 1), word(2, 1), word(3)], newPerDay: 10, now })
    expect(next).toEqual({ kind: 'review', card: older })
  })

  it('introduces the next unseen word in list order when nothing is due', () => {
    const next = pickNext({ cards: [], words: [word(1), word(2)], newPerDay: 10, now })
    expect(next.kind).toBe('meet')
    if (next.kind === 'meet') expect(next.word.id).toBe(1)
  })

  it('respects the daily new-word limit', () => {
    const today = new Date('2026-12-07T08:00:00').getTime()
    const words = [word(1, today), word(2, today), word(3)]
    const next = pickNext({ cards: [], words, newPerDay: 2, now })
    expect(next.kind).toBe('done')
  })

  it('learns ahead: shows a card due in a few minutes rather than ending', () => {
    const soon = cardDue(1, new Date(now.getTime() + 5 * 60 * 1000))
    const next = pickNext({ cards: [soon], words: [word(1, 1)], newPerDay: 0, now })
    expect(next).toEqual({ kind: 'review', card: soon })
  })

  it('is done when the next card is far away, and says when', () => {
    const tomorrow = new Date('2026-12-08T09:00:00')
    const next = pickNext({ cards: [cardDue(1, tomorrow)], words: [word(1, 1)], newPerDay: 0, now })
    expect(next).toEqual({ kind: 'done', nextDue: tomorrow })
  })
})

describe('estimateRemaining', () => {
  it('counts due and soon-due cards, plus four steps per new word still to come', () => {
    const due = cardDue(1, new Date(now.getTime() - 60_000))
    const soon = cardDue(2, new Date(now.getTime() + 5 * 60_000))
    const later = cardDue(3, new Date(now.getTime() + LEARN_AHEAD_MS + 60_000))
    const words = [word(1, 1), word(2, 1), word(3, 1), word(4), word(5)]
    // 2 cards within the window + 2 unseen words × (meet + 3 skills)
    expect(estimateRemaining({ cards: [due, soon, later], words, newPerDay: 10, now })).toBe(2 + 8)
  })

  it('caps new words at the daily limit and at the words left in the list', () => {
    const words = [word(1), word(2), word(3)]
    expect(estimateRemaining({ cards: [], words, newPerDay: 1, now })).toBe(4)
    expect(estimateRemaining({ cards: [], words, newPerDay: 10, now })).toBe(12)
  })

  it('is zero when nothing is left', () => {
    expect(estimateRemaining({ cards: [], words: [word(1, 1)], newPerDay: 10, now })).toBe(0)
  })
})
