import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addWords, clearAll, createList, db, deleteList, exportBackup, getSettings, importBackup, introduceWord, recordReview, saveSettings,
} from './db'
import { Rating } from './lib/scheduler'
import type { WordInput } from './lib/types'

const tisch: WordInput = { german: 'Tisch', article: 'der', plural: 'Tische', meaning: 'table', example: '', notes: '' }
const laufen: WordInput = { german: 'laufen', article: '', plural: '', meaning: 'to run', example: '', notes: '' }

beforeEach(clearAll)

describe('db', () => {
  it('adds words and skips duplicates already in the list', async () => {
    const list = await createList('Test')
    expect(await addWords(list, [tisch, laufen])).toEqual({ added: 2, updated: 0, skipped: 0 })
    expect(await addWords(list, [tisch, { ...tisch, german: 'Stuhl' }])).toEqual({ added: 1, updated: 0, skipped: 1 })
    expect(await db.words.count()).toBe(3)
  })

  it('re-importing a word fills in new details but keeps its progress', async () => {
    const list = await createList('Test')
    await addWords(list, [tisch])
    const word = (await db.words.toArray())[0]
    await introduceWord(word)
    const introducedAt = (await db.words.toArray())[0].introducedAt
    expect(introducedAt).toBeDefined()
    const result = await addWords(list, [{ ...tisch, type: 'noun', exampleEn: 'The table is new.', meaning: '' }])
    expect(result).toEqual({ added: 0, updated: 1, skipped: 0 })
    const after = (await db.words.toArray())[0]
    expect(after).toMatchObject({ type: 'noun', exampleEn: 'The table is new.', meaning: 'table' })
    expect(after.introducedAt).toBe(introducedAt)
    expect(await db.cards.count()).toBe(3)
  })

  it('introducing a word creates its three skill cards; reviewing moves the due date', async () => {
    const list = await createList('Test')
    await addWords(list, [tisch])
    const word = (await db.words.toArray())[0]
    const now = new Date('2026-12-06T10:00:00Z')
    await introduceWord(word, now)
    const cards = await db.cards.where('wordId').equals(word.id!).toArray()
    expect(cards.map((c) => c.skill).sort()).toEqual(['recognize', 'speak', 'type'])
    const updated = await recordReview(cards[0], Rating.Good, 'table', now)
    expect(updated.fsrs.due.getTime()).toBeGreaterThan(now.getTime())
    expect(await db.logs.count()).toBe(1)
  })

  it('backup → clear → restore brings everything back, with real Date objects', async () => {
    const list = await createList('Test')
    await addWords(list, [tisch, laufen])
    await saveSettings({ activeListId: list, newPerDay: 15 })
    const word = (await db.words.toArray())[0]
    await introduceWord(word)
    const backup = JSON.parse(JSON.stringify(await exportBackup()))
    await clearAll()
    expect(await db.words.count()).toBe(0)
    await importBackup(backup)
    expect(await db.words.count()).toBe(2)
    const cards = await db.cards.toArray()
    expect(cards).toHaveLength(3)
    expect(cards[0].fsrs.due).toBeInstanceOf(Date)
    expect((await getSettings()).newPerDay).toBe(15)
  })

  it('rejects files that are not backups', async () => {
    await expect(importBackup({ hello: 1 } as never)).rejects.toThrow(/not a Wortschatz backup/)
  })

  it('deleting a list removes its words and cards and clears it as active', async () => {
    const list = await createList('Test')
    await addWords(list, [tisch])
    await saveSettings({ activeListId: list })
    await introduceWord((await db.words.toArray())[0])
    await deleteList(list)
    expect(await db.words.count()).toBe(0)
    expect(await db.cards.count()).toBe(0)
    expect((await getSettings()).activeListId).toBeUndefined()
  })
})
