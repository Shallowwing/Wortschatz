import { describe, expect, it } from 'vitest'
import { clozeExample, fullForm, pickDistractors, wordType } from './content'
import type { Word } from './types'

const w = (id: number, german: string, meaning: string, article: Word['article'] = ''): Word =>
  ({ id, listId: 1, german, article, plural: '', meaning, example: '', notes: '' })

describe('clozeExample', () => {
  it('hides the word itself', () => {
    expect(clozeExample('Meine Adresse steht auf dem Brief.', 'Adresse')).not.toMatch(/Adresse/)
  })
  it('hides inflected forms sharing the stem', () => {
    expect(clozeExample('Der Bus ist heute früh abgefahren.', 'abfahren')).not.toMatch(/abgefahren/)
    expect(clozeExample('Wir haben drei Kisten Wasser getragen.', 'Kiste')).not.toMatch(/Kisten/)
  })
  it('keeps the rest of the sentence', () => {
    expect(clozeExample('Am Samstag spielen wir Tennis.', 'Tennis')).toMatch(/^Am Samstag spielen wir _+\.$/)
  })
  it('for nouns, also hides the article before the blank so it is not repeated or given away', () => {
    const out = clozeExample('Auf der Abbildung sehen Sie das Gerät.', 'Abbildung', 'die')
    expect(out).toMatch(/^Auf _+ sehen Sie das Gerät\.$/)
    expect(clozeExample('Die Abbildung ist klein.', 'Abbildung', 'die')).toMatch(/^_+ ist klein\.$/)
    expect(clozeExample('Ich habe eine Abbildung.', 'Abbildung', 'die')).toMatch(/^Ich habe _+\.$/)
  })
  it('leaves articles alone for non-nouns', () => {
    expect(clozeExample('Wir müssen die Straße überqueren.', 'überqueren')).toMatch(/die Straße/)
  })
  it('handles umlaut variants and reflexive verbs', () => {
    expect(clozeExample('Du musst dich beeilen.', 'sich beeilen')).not.toMatch(/beeilen/)
  })
})

describe('wordType', () => {
  it('uses the stored type, otherwise guesses nouns and verbs', () => {
    expect(wordType({ type: 'adverb', article: '', german: 'bald' })).toBe('adverb')
    expect(wordType({ article: 'der', german: 'Tisch' })).toBe('noun')
    expect(wordType({ article: '', german: 'sich beeilen' })).toBe('verb')
    expect(wordType({ article: '', german: 'abfahren' })).toBe('verb')
    expect(wordType({ article: '', german: 'schnell' })).toBe('')
  })
})

describe('pickDistractors', () => {
  const pool = [
    w(1, 'Tisch', 'table', 'der'), w(2, 'Stuhl', 'chair', 'der'), w(3, 'Haus', 'house', 'das'),
    w(4, 'Auto', 'car', 'das'), w(5, 'laufen', 'to run'), w(6, 'Bank', 'table', 'die'),
  ]
  it('returns distinct wrong meanings, never the right one', () => {
    const d = pickDistractors(pool[0], pool, 3, () => 0.3)
    expect(d).toHaveLength(3)
    expect(d).not.toContain('table')
    expect(new Set(d).size).toBe(3)
  })
  it('prefers the same kind of word (nouns for a noun)', () => {
    const d = pickDistractors(pool[0], pool, 3, () => 0.5)
    expect(d).not.toContain('to run')
  })
})

describe('fullForm', () => {
  it('shows article and plural for nouns', () => {
    expect(fullForm({ article: 'der', german: 'Tisch', plural: 'Tische' })).toBe('der Tisch, die Tische')
    expect(fullForm({ article: 'die', german: 'Ahnung', plural: '' })).toBe('die Ahnung')
    expect(fullForm({ article: '', german: 'laufen', plural: '' })).toBe('laufen')
  })
})
