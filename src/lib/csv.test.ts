import { describe, expect, it } from 'vitest'
import { CSV_TEMPLATE, parseWordCsv, wordsToCsv } from './csv'

describe('parseWordCsv', () => {
  it('parses the template', () => {
    const { words, errors } = parseWordCsv(CSV_TEMPLATE)
    expect(errors).toEqual([])
    expect(words).toHaveLength(2)
    expect(words[0]).toMatchObject({ german: 'Tisch', article: 'der', plural: 'Tische', meaning: 'table' })
    expect(words[1].notes).toBe('fährt ab, fuhr ab, ist abgefahren')
    expect(words[1]).toMatchObject({ type: 'verb', exampleEn: 'The bus left early today.' })
  })

  it('reports bad rows with line numbers instead of dropping them silently', () => {
    const csv = 'german,article,meaning\nTisch,der,table\n,der,missing word\nHaus,dem,house\nAuto,das,\n'
    const { words, errors } = parseWordCsv(csv)
    expect(words.map((w) => w.german)).toEqual(['Tisch'])
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5])
    expect(errors[1].message).toMatch(/der, die, das/)
  })

  it('requires german and meaning columns', () => {
    const { errors } = parseWordCsv('word,translation\nTisch,table\n')
    expect(errors).toHaveLength(2)
    expect(errors[0].line).toBe(1)
  })

  it('accepts a header in any case, a BOM, and missing optional columns', () => {
    const { words, errors } = parseWordCsv('﻿German,Meaning\nlaufen,to run\n')
    expect(errors).toEqual([])
    expect(words[0]).toEqual({ german: 'laufen', article: '', plural: '', meaning: 'to run', example: '', notes: '', type: '', exampleEn: '' })
  })

  it('round-trips through wordsToCsv, including commas and quotes', () => {
    const original = parseWordCsv(CSV_TEMPLATE).words
    original[0].example = 'Er sagt: "Hallo, du!"'
    const { words, errors } = parseWordCsv(wordsToCsv(original))
    expect(errors).toEqual([])
    expect(words).toEqual(original)
  })
})
