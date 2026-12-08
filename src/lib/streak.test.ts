import { describe, expect, it } from 'vitest'
import { DAILY_GOAL, streakStatus } from './streak'

/** `n` answers at noon on the given local date. */
const day = (date: string, n = DAILY_GOAL) => Array.from({ length: n }, (_, i) => new Date(`${date}T12:00:${String(i % 60).padStart(2, '0')}`).getTime())
const at = (s: string) => new Date(s)

describe('streakStatus', () => {
  it('is a faint fire with no streak for someone who has never studied', () => {
    expect(streakStatus([], at('2026-12-08T10:00:00'))).toEqual({ state: 'faint', streak: 0, today: 0, best: 0 })
  })

  it('burns once today reaches the goal, counting the days before it', () => {
    const times = [...day('2026-12-06'), ...day('2026-12-07'), ...day('2026-12-08')]
    expect(streakStatus(times, at('2026-12-08T15:00:00'))).toMatchObject({ state: 'burning', streak: 3, today: DAILY_GOAL })
  })

  it('stays faint, keeping the streak, while today is not done yet', () => {
    const times = [...day('2026-12-06'), ...day('2026-12-07'), ...day('2026-12-08', 4)]
    expect(streakStatus(times, at('2026-12-08T15:00:00'))).toMatchObject({ state: 'faint', streak: 2, today: 4 })
  })

  it('is on the brink after 9 pm if today is still not done', () => {
    const times = [...day('2026-12-07')]
    expect(streakStatus(times, at('2026-12-08T21:30:00'))).toMatchObject({ state: 'brink', streak: 1 })
  })

  it('goes out after a whole missed day, but remembers the best streak', () => {
    const times = [...day('2026-12-01'), ...day('2026-12-02'), ...day('2026-12-03'), ...day('2026-12-06')]
    expect(streakStatus(times, at('2026-12-08T10:00:00'))).toEqual({ state: 'out', streak: 0, today: 0, best: 3 })
  })

  it('does not count a day with fewer answers than the goal', () => {
    const times = [...day('2026-12-06'), ...day('2026-12-07', DAILY_GOAL - 1)]
    expect(streakStatus(times, at('2026-12-08T10:00:00'))).toMatchObject({ state: 'out', streak: 0, best: 1 })
  })

  it('splits days at local midnight', () => {
    const times = [...day('2026-12-07', 5), ...Array.from({ length: 5 }, () => at('2026-12-07T23:59:00').getTime())]
    expect(streakStatus(times, at('2026-12-08T00:01:00'))).toMatchObject({ state: 'faint', streak: 1, today: 0 })
  })
})
