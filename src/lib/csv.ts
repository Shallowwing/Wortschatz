/** Import/export of word lists as CSV: german,article,plural,meaning,example,notes,type,example_en */
import Papa from 'papaparse'
import type { Article, WordInput } from './types'

export const CSV_COLUMNS = ['german', 'article', 'plural', 'meaning', 'example', 'notes', 'type', 'example_en'] as const

export const CSV_TEMPLATE =
  'german,article,plural,meaning,example,notes,type,example_en\n' +
  'Tisch,der,Tische,table,Die Schlüssel liegen auf dem Tisch.,,noun,The keys are on the table.\n' +
  'abfahren,,,to depart; to leave,Der Bus ist heute früh abgefahren.,"fährt ab, fuhr ab, ist abgefahren",verb,The bus left early today.\n'

export interface CsvRowError {
  /** 1-based line number in the file (header = line 1). */
  line: number
  message: string
}

export interface CsvParseResult {
  words: WordInput[]
  errors: CsvRowError[]
}

const ARTICLES: Article[] = ['', 'der', 'die', 'das']

export function parseWordCsv(text: string): CsvParseResult {
  // Strip a byte-order mark and normalise Windows/old-Mac line endings.
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  const parsed = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase(),
  })
  const errors: CsvRowError[] = []
  const fields = parsed.meta.fields ?? []
  for (const required of ['german', 'meaning']) {
    if (!fields.includes(required)) {
      errors.push({ line: 1, message: `Missing the "${required}" column in the header row.` })
    }
  }
  if (errors.length) return { words: [], errors }

  for (const e of parsed.errors) {
    errors.push({ line: (e.row ?? 0) + 2, message: e.message })
  }

  const words: WordInput[] = []
  parsed.data.forEach((row, i) => {
    const line = i + 2
    const get = (k: string) => (row[k] ?? '').toString().trim()
    const german = get('german')
    const meaning = get('meaning')
    const article = get('article').toLowerCase() as Article
    if (!german) return void errors.push({ line, message: 'The "german" cell is empty.' })
    if (!meaning) return void errors.push({ line, message: `"${german}" has no meaning.` })
    if (!ARTICLES.includes(article)) {
      return void errors.push({ line, message: `"${german}": article must be der, die, das or empty (got "${get('article')}").` })
    }
    words.push({
      german,
      article,
      plural: get('plural'),
      meaning,
      example: get('example'),
      notes: get('notes'),
      type: get('type').toLowerCase(),
      exampleEn: get('example_en'),
    })
  })
  return { words, errors }
}

export function wordsToCsv(words: WordInput[]): string {
  return Papa.unparse(
    words.map((w) => ({
      german: w.german, article: w.article, plural: w.plural,
      meaning: w.meaning, example: w.example, notes: w.notes,
      type: w.type ?? '', example_en: w.exampleEn ?? '',
    })),
    { columns: [...CSV_COLUMNS], newline: '\n' },
  ) + '\n'
}
