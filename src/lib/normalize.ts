/**
 * Answer checking for typed and spoken German.
 *
 * Rules (from the design):
 * - ae/oe/ue/ss typed instead of ä/ö/ü/ß is accepted as correct.
 * - Right letters but wrong capitalisation (e.g. a lowercase noun) is "almost" (Hard).
 * - Wrong or missing article on a noun is "wrong" (Again), with the article flagged.
 * - Alternatives in the headword are accepted: "gern/gerne", "meist(ens)", "(sich) anziehen".
 */
import type { Article } from './types'

export type TypedResult = 'correct' | 'almost' | 'wrong'

export interface TypedGrade {
  result: TypedResult
  /** Short, plain-English explanations of what was off. */
  issues: string[]
  /** The full expected answer, e.g. "der Tisch". */
  expected: string
}

const UMLAUT_FOLD: Record<string, string> = {
  ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss', ẞ: 'SS',
}

/** Collapse whitespace, unify quotes/ellipses, drop trailing punctuation. */
export function tidy(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[…]/g, '...')
    .replace(/\s*\.\.\.\s*/g, ' ... ')
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[!?.,;:]+$/g, '')
    .trim()
}

/** Spell umlauts and ß out (ä→ae, ß→ss), keeping letter case. */
export function foldUmlauts(s: string): string {
  return s.replace(/[äöüÄÖÜßẞ]/g, (c) => UMLAUT_FOLD[c] ?? c)
}

export function loose(s: string): string {
  return foldUmlauts(tidy(s)).toLowerCase()
}

/**
 * All accepted spellings of a headword.
 * "gern/gerne" → [gern, gerne]; "meist(ens)" → [meistens, meist];
 * "(sich) anziehen" → [sich anziehen, anziehen].
 */
export function headwordForms(german: string): string[] {
  const forms = new Set<string>()
  const variants = german.includes('/') && !german.includes(' / ')
    ? german.split('/').map((v) => v.trim()).filter(Boolean)
    : [german]
  for (const v of variants) {
    // Optional parenthesised parts: include both with and without them.
    let pending = [v]
    while (pending.some((p) => /\([^)]*\)/.test(p))) {
      pending = pending.flatMap((p) => {
        const m = p.match(/\(([^)]*)\)/)
        if (!m) return [p]
        return [p.replace(m[0], m[1]), p.replace(m[0], '')]
      })
    }
    for (const p of pending) forms.add(tidy(p))
  }
  return [...forms].filter(Boolean)
}

export function fullAnswer(article: Article, german: string): string {
  return article ? `${article} ${german}` : german
}

const ARTICLE_RE = /^(der|die|das)\s+/i

export function gradeTyped(article: Article, german: string, typed: string): TypedGrade {
  const expected = fullAnswer(article, german)
  const issues: string[] = []
  let input = tidy(typed)
  if (!input) return { result: 'wrong', issues: ['No answer typed.'], expected }

  // Split off a typed article.
  let typedArticle = ''
  const m = input.match(ARTICLE_RE)
  if (m) {
    typedArticle = m[1].toLowerCase()
    input = input.slice(m[0].length)
  }

  const forms = headwordForms(german)
  const exact = forms.some((f) => foldUmlauts(f) === foldUmlauts(input))
  const caseOnly = !exact && forms.some((f) => loose(f) === loose(input))
  // Reflexive verbs: "amüsieren" for "sich amüsieren" is close but incomplete.
  const missingSich = !exact && !caseOnly &&
    forms.some((f) => f.startsWith('sich ') && loose(f.slice(5)) === loose(input))

  let result: TypedResult
  if (exact) result = 'correct'
  else if (caseOnly) {
    result = 'almost'
    issues.push(article ? 'Nouns are capitalised in German.' : 'Check the capital letters.')
  } else if (missingSich) {
    result = 'almost'
    issues.push('Don\'t forget "sich" — it\'s a reflexive verb.')
  } else {
    result = 'wrong'
    issues.push('The word is spelled differently.')
  }

  if (article) {
    if (!typedArticle) {
      result = 'wrong'
      issues.unshift(`Missing the article: it's "${article}".`)
    } else if (typedArticle !== article) {
      result = 'wrong'
      issues.unshift(`Wrong article: it's "${article}", not "${typedArticle}".`)
    }
  } else if (typedArticle && result !== 'wrong' && !forms.some((f) => ARTICLE_RE.test(f))) {
    // Typed an article for a word that has none (e.g. a verb): tolerate, but say so.
    issues.push('This word has no article.')
  }

  return { result, issues, expected }
}

/** Words in a spoken transcript, normalised for comparison. */
function speechTokens(s: string): string[] {
  return loose(s)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * Did the speech recogniser hear the word? The article is not required
 * (recognisers often drop or mishear it); the headword must appear.
 */
export function speechMatches(german: string, transcripts: string[]): boolean {
  const targets = headwordForms(german).map((f) =>
    speechTokens(f.replace(/^sich\s+/i, '')).filter((t) => t !== '...'),
  )
  return transcripts.some((t) => {
    const heard = speechTokens(t)
    const joined = ' ' + heard.join(' ') + ' '
    return targets.some((target) => target.length > 0 && joined.includes(' ' + target.join(' ') + ' '))
  })
}
