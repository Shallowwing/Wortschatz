import { useCallback, useEffect, useState } from 'react'
import { db } from '../db'
import type { SkillCard, Word } from '../lib/types'

/** Load all words and skill cards of one list. `reload` re-reads them. */
export function useListData(listId: number | undefined) {
  const [data, setData] = useState<{ words: Word[]; cards: SkillCard[] } | null>(null)

  const reload = useCallback(async () => {
    if (listId === undefined) return setData({ words: [], cards: [] })
    const [words, cards] = await Promise.all([
      db.words.where('listId').equals(listId).sortBy('id'),
      db.cards.where('listId').equals(listId).toArray(),
    ])
    setData({ words, cards })
  }, [listId])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, reload, setData }
}
