/**
 * The daily streak, worked out from the review log (no extra storage).
 * A day counts when you answer at least DAILY_GOAL cards in it (local time).
 */

export const DAILY_GOAL = 10
/** From this hour, an unfinished day puts the fire on the brink. */
export const BRINK_HOUR = 21

export type FireState = 'burning' | 'faint' | 'brink' | 'out'

export interface StreakStatus {
  state: FireState
  /** Days in a row with the goal met, up to today (or yesterday, while today is still open). */
  streak: number
  /** Cards answered today. */
  today: number
  /** Longest run ever. */
  best: number
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** `answerTimes`: when each card was answered (ms timestamps, any order). */
export function streakStatus(answerTimes: number[], now: Date, goal = DAILY_GOAL): StreakStatus {
  const perDay = new Map<string, number>()
  for (const t of answerTimes) {
    const k = dayKey(new Date(t))
    perDay.set(k, (perDay.get(k) ?? 0) + 1)
  }
  const met = (d: Date) => (perDay.get(dayKey(d)) ?? 0) >= goal

  const today = perDay.get(dayKey(now)) ?? 0
  const todayMet = today >= goal
  let streak = 0
  for (let d = todayMet ? now : addDays(now, -1); met(d); d = addDays(d, -1)) streak++

  // longest run: walk the days that met the goal in date order
  const metDays = [...perDay.entries()]
    .filter(([, n]) => n >= goal)
    .map(([k]) => { const [y, m, dd] = k.split('-').map(Number); return new Date(y, m - 1, dd) })
    .sort((a, b) => a.getTime() - b.getTime())
  let best = 0, run = 0, prev: Date | undefined
  for (const d of metDays) {
    run = prev && dayKey(addDays(prev, 1)) === dayKey(d) ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }

  let state: FireState
  if (todayMet) state = 'burning'
  else if (streak > 0) state = now.getHours() >= BRINK_HOUR ? 'brink' : 'faint'
  else state = best > 0 ? 'out' : 'faint' // a first-timer gets a small fire waiting, not a dead one
  return { state, streak, today, best }
}
