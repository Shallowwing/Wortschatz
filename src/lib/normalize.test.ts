import { describe, expect, it } from 'vitest'
import { gradeTyped, headwordForms, speechMatches } from './normalize'

describe('gradeTyped', () => {
  it('accepts the exact answer', () => {
    expect(gradeTyped('der', 'Tisch', 'der Tisch').result).toBe('correct')
  })

  it('accepts ae/oe/ue/ss for umlauts and ß', () => {
    expect(gradeTyped('der', 'Flughafen', 'der Flughafen').result).toBe('correct')
    expect(gradeTyped('die', 'Tür', 'die Tuer').result).toBe('correct')
    expect(gradeTyped('', 'fließen', 'fliessen').result).toBe('correct')
    expect(gradeTyped('', 'ähnlich', 'aehnlich').result).toBe('correct')
  })

  it('treats a lowercase noun as almost (Hard)', () => {
    const g = gradeTyped('der', 'Tisch', 'der tisch')
    expect(g.result).toBe('almost')
    expect(g.issues.join(' ')).toMatch(/capitalised/)
  })

  it('marks a wrong article as wrong and says which is right', () => {
    const g = gradeTyped('der', 'Tisch', 'die Tisch')
    expect(g.result).toBe('wrong')
    expect(g.issues[0]).toMatch(/"der"/)
  })

  it('marks a missing article as wrong', () => {
    expect(gradeTyped('das', 'Haus', 'Haus').result).toBe('wrong')
  })

  it('is case-insensitive for the article itself', () => {
    expect(gradeTyped('der', 'Tisch', 'Der Tisch').result).toBe('correct')
  })

  it('marks a misspelling as wrong', () => {
    expect(gradeTyped('', 'abfahren', 'abfaren').result).toBe('wrong')
  })

  it('ignores extra spaces and a trailing full stop / exclamation mark', () => {
    expect(gradeTyped('', 'Achtung!', '  Achtung ').result).toBe('correct')
    expect(gradeTyped('', 'gehen', 'gehen.').result).toBe('correct')
  })

  it('accepts slash and bracket alternatives', () => {
    expect(gradeTyped('', 'gern/gerne', 'gerne').result).toBe('correct')
    expect(gradeTyped('', 'meist(ens)', 'meist').result).toBe('correct')
    expect(gradeTyped('', 'meist(ens)', 'meistens').result).toBe('correct')
    expect(gradeTyped('', '(sich) anziehen', 'anziehen').result).toBe('correct')
  })

  it('treats a reflexive verb without "sich" as almost', () => {
    expect(gradeTyped('', 'sich amüsieren', 'amüsieren').result).toBe('almost')
    expect(gradeTyped('', 'sich amüsieren', 'sich amuesieren').result).toBe('correct')
  })

  it('handles empty input', () => {
    expect(gradeTyped('der', 'Tisch', '   ').result).toBe('wrong')
  })
})

describe('headwordForms', () => {
  it('expands alternatives', () => {
    expect(headwordForms('wie viel(e)').sort()).toEqual(['wie viel', 'wie viele'])
  })
})

describe('speechMatches', () => {
  it('matches when the word was heard, with or without article', () => {
    expect(speechMatches('Tisch', ['der Tisch'])).toBe(true)
    expect(speechMatches('Tisch', ['Tisch'])).toBe(true)
  })
  it('matches umlauts regardless of how the recogniser spells them', () => {
    expect(speechMatches('Flughafen', ['flughafen'])).toBe(true)
    expect(speechMatches('Tür', ['die Tür'])).toBe(true)
  })
  it('checks every alternative transcript', () => {
    expect(speechMatches('abfahren', ['ab fahren', 'abfahren'])).toBe(true)
  })
  it('rejects a different word', () => {
    expect(speechMatches('Tisch', ['Fisch'])).toBe(false)
  })
  it('ignores "sich" for reflexive verbs', () => {
    expect(speechMatches('sich beeilen', ['beeilen'])).toBe(true)
  })
})
