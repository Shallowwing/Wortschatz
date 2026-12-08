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
export function clozeExample(example: string, german: string, article = ''): string {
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
  const blanked = example.replace(/[\p{L}\p{N}-]+/gu, (tok) => {
    const t = loose(tok)
    // Also try without a participle "ge" (abgefahren → abfahren, gemacht → macht).
    const variants = [t, t.replace('ge', '')]
    const hit = stems.some((s) =>
      variants.some((v) => v === s || v.startsWith(s) || (s.length >= 4 && v.includes(s))),
    )
    return hit ? '_'.repeat(Math.max(3, Math.min(tok.length, 10))) : tok
  })
  if (!article) return blanked
  // For nouns, also hide the article in front of the blank: the learner types "die Abbildung",
  // so "Auf der ___" would both repeat the article and give the gender away.
  return blanked.replace(DETERMINER_BEFORE_BLANK, (_m, _det: string, blank: string) => '_'.repeat(Math.min(blank.length + 4, 14)))
}

const DETERMINER_BEFORE_BLANK =
  /(?<![\p{L}])(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|kein|keine|keinen|keinem|keiner|keines)\s+(_{3,})/giu

/** The word type to show: the stored one, or a best guess for lists that don't have it. */
export function wordType(w: Pick<Word, 'type' | 'article' | 'german'>): string {
  if (w.type) return w.type
  if (w.article) return 'noun'
  const g = w.german.trim()
  if (/^\(?sich\b/.test(g) || /^[a-zäöüß]+(en|ern|eln)$/.test(g)) return 'verb'
  return ''
}

export function genderOf(article: Word['article']): string {
  return article === 'der' ? 'masculine' : article === 'die' ? 'feminine' : article === 'das' ? 'neuter' : ''
}

/** "die Abbildung" — the dictionary form with its article, without the plural. */
export function headword(w: Pick<Word, 'article' | 'german'>): string {
  return w.article ? `${w.article} ${w.german}` : w.german
}

/** "der Tisch, die Tische" — the full noun card line. */
export function fullForm(w: Pick<Word, 'article' | 'german' | 'plural'>): string {
  if (!w.article) return w.german
  return w.plural ? `${w.article} ${w.german}, die ${w.plural}` : `${w.article} ${w.german}`
}
