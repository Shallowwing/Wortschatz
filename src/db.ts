/** Browser storage (IndexedDB via Dexie) and the operations the screens use. */
import Dexie, { type EntityTable } from 'dexie'
import { newSkillCards, review as reviewCard } from './lib/scheduler'
import type { Grade } from 'ts-fsrs'
import {
  DEFAULT_SETTINGS, type ReviewLogEntry, type Settings, type SkillCard, type Word, type WordInput, type WordList,
} from './lib/types'

class WortschatzDB extends Dexie {
  lists!: EntityTable<WordList, 'id'>
  words!: EntityTable<Word, 'id'>
  cards!: EntityTable<SkillCard, 'id'>
  logs!: EntityTable<ReviewLogEntry, 'id'>
  settings!: EntityTable<{ key: string; value: Settings }, 'key'>

  constructor(name = 'wortschatz') {
    super(name)
    this.version(1).stores({
      lists: '++id, name',
      words: '++id, listId',
      cards: '++id, wordId, listId',
      logs: '++id, cardId, wordId, at',
      settings: 'key',
    })
  }
}

export const db = new WortschatzDB()

// ---- settings ----

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('main')
  return { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) }
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch }
  await db.settings.put({ key: 'main', value: next })
  return next
}

// ---- lists & words ----

export async function createList(name: string): Promise<number> {
  return (await db.lists.add({ name: name.trim() || 'My list', createdAt: Date.now() })) as number
}

export async function renameList(id: number, name: string) {
  await db.lists.update(id, { name: name.trim() || 'My list' })
}

export async function deleteList(id: number) {
  await db.transaction('rw', [db.lists, db.words, db.cards, db.logs, db.settings], async () => {
    const wordIds = (await db.words.where('listId').equals(id).primaryKeys()) as number[]
    await db.logs.where('wordId').anyOf(wordIds).delete()
    await db.cards.where('listId').equals(id).delete()
    await db.words.where('listId').equals(id).delete()
    await db.lists.delete(id)
    const s = await getSettings()
    if (s.activeListId === id) await saveSettings({ activeListId: undefined })
  })
}

/**
 * Add words to a list. A word already in the list (same article + word) is not duplicated;
 * instead its details are refreshed from the import (progress is kept), which is how a
 * re-imported list picks up new columns such as word type or translations.
 */
export async function addWords(
  listId: number,
  words: WordInput[],
): Promise<{ added: number; updated: number; skipped: number }> {
  const existing = await db.words.where('listId').equals(listId).toArray()
  const key = (w: WordInput) => `${w.article}|${w.german}`.toLowerCase()
  const byKey = new Map(existing.map((w) => [key(w), w]))
  const seen = new Set<string>()
  const fresh: Word[] = []
  const changed: Word[] = []
  for (const w of words) {
    const k = key(w)
    if (seen.has(k)) continue
    seen.add(k)
    const old = byKey.get(k)
    if (!old) {
      fresh.push({ ...w, listId })
      continue
    }
    const patch: Partial<WordInput> = {}
    for (const field of CONTENT_FIELDS) {
      const v = w[field]
      if (v && v !== old[field]) patch[field] = v
    }
    if (Object.keys(patch).length) changed.push({ ...old, ...patch })
  }
  await db.transaction('rw', db.words, async () => {
    await db.words.bulkAdd(fresh)
    await db.words.bulkPut(changed)
  })
  return { added: fresh.length, updated: changed.length, skipped: words.length - fresh.length - changed.length }
}

/** Fields an import may fill in or refresh on an existing word. */
const CONTENT_FIELDS = ['plural', 'meaning', 'example', 'notes', 'type', 'exampleEn'] as const

export async function updateWord(id: number, patch: Partial<WordInput>) {
  await db.words.update(id, patch)
}

export async function deleteWord(id: number) {
  await db.transaction('rw', [db.words, db.cards, db.logs], async () => {
    await db.logs.where('wordId').equals(id).delete()
    await db.cards.where('wordId').equals(id).delete()
    await db.words.delete(id)
  })
}

// ---- studying ----

/** "Meet the word": mark it introduced and create its three skill cards. */
export async function introduceWord(word: Word, now = new Date()): Promise<SkillCard[]> {
  if (word.id === undefined) throw new Error('word has no id')
  const cards = newSkillCards(word.id, word.listId, now)
  await db.transaction('rw', [db.words, db.cards], async () => {
    await db.words.update(word.id!, { introducedAt: now.getTime() })
    const ids = (await db.cards.bulkAdd(cards, { allKeys: true })) as number[]
    cards.forEach((c, i) => (c.id = ids[i]))
  })
  return cards
}

export async function recordReview(card: SkillCard, rating: Grade, answer: string, now = new Date()): Promise<SkillCard> {
  const updated: SkillCard = { ...card, fsrs: reviewCard(card.fsrs, rating, now) }
  await db.transaction('rw', [db.cards, db.logs], async () => {
    await db.cards.put(updated)
    await db.logs.add({ cardId: card.id!, wordId: card.wordId, skill: card.skill, rating, at: now.getTime(), answer })
  })
  return updated
}

/** When every card was answered, oldest first. The streak is worked out from these. */
export async function answerTimes(): Promise<number[]> {
  return (await db.logs.orderBy('at').keys()) as number[]
}

// ---- backup ----

export interface Backup {
  app: 'wortschatz'
  version: 1
  exportedAt: string
  lists: WordList[]
  words: Word[]
  cards: SkillCard[]
  logs: ReviewLogEntry[]
  settings: Settings
}

export async function exportBackup(): Promise<Backup> {
  return {
    app: 'wortschatz',
    version: 1,
    exportedAt: new Date().toISOString(),
    lists: await db.lists.toArray(),
    words: await db.words.toArray(),
    cards: await db.cards.toArray(),
    logs: await db.logs.toArray(),
    settings: await getSettings(),
  }
}

/** Replace everything with a backup. Dates inside cards are revived from JSON strings. */
export async function importBackup(data: Backup) {
  if (data?.app !== 'wortschatz' || data.version !== 1) throw new Error('This file is not a Wortschatz backup.')
  const reviveCard = (c: SkillCard): SkillCard => ({
    ...c,
    fsrs: {
      ...c.fsrs,
      due: new Date(c.fsrs.due),
      last_review: c.fsrs.last_review ? new Date(c.fsrs.last_review) : undefined,
    },
  })
  await db.transaction('rw', [db.lists, db.words, db.cards, db.logs, db.settings], async () => {
    await Promise.all([db.lists.clear(), db.words.clear(), db.cards.clear(), db.logs.clear(), db.settings.clear()])
    await db.lists.bulkAdd(data.lists)
    await db.words.bulkAdd(data.words)
    await db.cards.bulkAdd(data.cards.map(reviveCard))
    await db.logs.bulkAdd(data.logs)
    await db.settings.put({ key: 'main', value: data.settings })
  })
}

export async function clearAll() {
  await db.transaction('rw', [db.lists, db.words, db.cards, db.logs, db.settings], async () => {
    await Promise.all([db.lists.clear(), db.words.clear(), db.cards.clear(), db.logs.clear(), db.settings.clear()])
  })
}
