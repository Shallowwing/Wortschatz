/** Helpers that turn a word into exercise content. */
import { loose } from './normalize'
import type { Word } from './types'

/** Pick `n` wrong meanings from the pool, preferring words of the same kind. */
export function pickDistractors(word: Word, pool: Word[], n = 3, rand: () => number = Math.random): string[] {
  const kind = (w: Word) => (w.article ? 'noun' : /^(sich |\(sich)/.test(w.german) || /en$|ern$|eln$/.test(w.german) ? 'verb' : 'other')
  const target = loose(word.meaning)
  const seen = new Set([target])
  const candidates = pool.filter((w) => w.id !== word.id && !seen.has(loose(w.meaning)))
  const shuffle = <T,>(a: T[]) => {
    const b = [...a]
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[b[i], b[j]] = [b[j], b[i]]
    }
    return b
  }
  const same = shuffle(candidates.filter((w) => kind(w) === kind(word)))
  const other = shuffle(candidates.filter((w) => kind(w) !== kind(word)))
  const out: string[] = []
  for (const w of [...same, ...other]) {
    const key = loose(w.meaning)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(w.meaning)
    if (out.length === n) break
  }
  return out
}

export function shuffled<T>(items: T[], rand: () => number = Math.random): T[] {
  const b = [...items]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

/**
 * Hide the word inside its example sentence so the sentence doesn't give the answer away.
 * Matches the word itself, inflected forms sharing its stem, and separable-verb parts.
 */
export function clozeExample(example: string, german: string): string {
  if (!example) return ''
  const core = german
    .replace(/\([^)]*\)/g, '')
    .replace(/^sich\s+/i, '')
    .split(/[\s/]+/)
    .filter((p) => p.length > 1 && p !== '...' && p !== '…')
  const stems = core.map((w) => {
    const l = loose(w)
    const stem = l.replace(/(en|ern|eln|n|e)$/, '')
    return stem.length >= 4 ? stem : l
  })
  return example.replace(/[\p{L}\p{N}-]+/gu, (tok) => {
    const t = loose(tok)
    // Also try without a participle "ge" (abgefahren → abfahren, gemacht → macht).
    const variants = [t, t.replace('ge', '')]
    const hit = stems.some((s) =>
      variants.some((v) => v === s || v.startsWith(s) || (s.length >= 4 && v.includes(s))),
    )
    return hit ? '_'.repeat(Math.max(3, Math.min(tok.length, 10))) : tok
  })
}

/** "der Tisch, die Tische" — the full noun card line. */
export function fullForm(w: Pick<Word, 'article' | 'german' | 'plural'>): string {
  if (!w.article) return w.german
  return w.plural ? `${w.article} ${w.german}, die ${w.plural}` : `${w.article} ${w.german}`
}
