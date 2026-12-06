import { describe, expect, it } from 'vitest'
import { State } from 'ts-fsrs'
import { MASTERY_DAYS, newSkillCards, Rating, ratingForTyped, review, wordStatus } from './scheduler'
import type { SkillCard } from './types'

const now = new Date('2026-12-07T09:00:00Z')

describe('newSkillCards', () => {
  it('creates recognize, type and speak cards, due now, in that order', () => {
    const cards = newSkillCards(1, 1, now)
    expect(cards.map((c) => c.skill)).toEqual(['recognize', 'type', 'speak'])
    const dues = cards.map((c) => c.fsrs.due.getTime())
    expect(dues[0]).toBeLessThan(dues[1])
    expect(dues[1]).toBeLessThan(dues[2])
    expect(dues[2] - now.getTime()).toBeLessThan(10)
  })
})

describe('ratingForTyped', () => {
  it('maps grading results to FSRS ratings', () => {
    expect(ratingForTyped('correct')).toBe(Rating.Good)
    expect(ratingForTyped('almost')).toBe(Rating.Hard)
    expect(ratingForTyped('wrong')).toBe(Rating.Again)
  })
})

describe('review', () => {
  it('pushes the due date further out after Good than after Again', () => {
    const [card] = newSkillCards(1, 1, now)
    const good = review(card.fsrs, Rating.Good, now)
    const again = review(card.fsrs, Rating.Again, now)
    expect(good.due.getTime()).toBeGreaterThan(again.due.getTime())
    expect(good.reps).toBe(1)
  })
})

function withInterval(card: SkillCard, days: number): SkillCard {
  return { ...card, fsrs: { ...card.fsrs, state: State.Review, scheduled_days: days } }
}

describe('wordStatus', () => {
  it('is new with no cards', () => {
    expect(wordStatus([])).toBe('new')
  })
  it('is learning until every skill reaches the mastery interval', () => {
    const cards = newSkillCards(1, 1, now)
    expect(wordStatus(cards)).toBe('learning')
    const two = [withInterval(cards[0], 30), withInterval(cards[1], 30), withInterval(cards[2], MASTERY_DAYS - 1)]
    expect(wordStatus(two)).toBe('learning')
  })
  it('is mastered when all three skills are at 21+ days', () => {
    const cards = newSkillCards(1, 1, now).map((c) => withInterval(c, MASTERY_DAYS))
    expect(wordStatus(cards)).toBe('mastered')
  })
})
