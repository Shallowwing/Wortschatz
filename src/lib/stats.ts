/** Per-list progress: how many words are new, being learned, or mastered. */
import { wordStatus, type WordStatus } from './scheduler'
import type { SkillCard, Word } from './types'

export interface ListStats {
  total: number
  new: number
  learning: number
  mastered: number
  statusById: Map<number, WordStatus>
}

export function groupCardsByWord(cards: SkillCard[]): Map<number, SkillCard[]> {
  const m = new Map<number, SkillCard[]>()
  for (const c of cards) {
    const arr = m.get(c.wordId)
    if (arr) arr.push(c)
    else m.set(c.wordId, [c])
  }
  return m
}

export function listStats(words: Word[], cards: SkillCard[]): ListStats {
  const byWord = groupCardsByWord(cards)
  const out: ListStats = { total: words.length, new: 0, learning: 0, mastered: 0, statusById: new Map() }
  for (const w of words) {
    const s = wordStatus(byWord.get(w.id!) ?? [])
    out[s]++
    out.statusById.set(w.id!, s)
  }
  return out
}
