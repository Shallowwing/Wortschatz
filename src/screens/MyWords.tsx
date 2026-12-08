import { useEffect, useMemo, useState } from 'react'
import { db } from '../db'
import { loose } from '../lib/normalize'
import { isSkillMastered, type WordStatus } from '../lib/scheduler'
import { groupCardsByWord, listStats } from '../lib/stats'
import { SKILLS, type Skill, type SkillCard, type Word, type WordList } from '../lib/types'

const SKILL_LABEL: Record<Skill, string> = { recognize: 'Recognise', type: 'Type', speak: 'Say' }

interface Learned {
  word: Word
  status: Exclude<WordStatus, 'new'>
  /** Which skills are already solid (review gap of 21 days or more). */
  solid: Set<Skill>
}

/** The words you've started on, across all lists: what's mastered and what you're still learning. */
export default function MyWords({ lists }: { lists: WordList[] }) {
  const [data, setData] = useState<{ words: Word[]; cards: SkillCard[] } | null>(null)
  const [tab, setTab] = useState<'learning' | 'mastered'>('learning')
  const [query, setQuery] = useState('')

  useEffect(() => {
    void Promise.all([db.words.toArray(), db.cards.toArray()]).then(([words, cards]) => setData({ words, cards }))
  }, [])

  const learned = useMemo(() => {
    if (!data) return []
    const stats = listStats(data.words, data.cards)
    const byWord = groupCardsByWord(data.cards)
    const out: Learned[] = []
    for (const word of data.words) {
      const status = stats.statusById.get(word.id!)
      if (!status || status === 'new') continue // not started yet: not shown here
      const solid = new Set((byWord.get(word.id!) ?? []).filter((c) => isSkillMastered(c.fsrs)).map((c) => c.skill))
      out.push({ word, status, solid })
    }
    // most recently met first
    return out.sort((a, b) => (b.word.introducedAt ?? 0) - (a.word.introducedAt ?? 0))
  }, [data])

  if (!data) return null

  const counts = { learning: learned.filter((l) => l.status === 'learning').length, mastered: learned.filter((l) => l.status === 'mastered').length }
  const q = loose(query.trim())
  const shown = learned.filter((l) => l.status === tab && (!q || loose(`${l.word.article} ${l.word.german} ${l.word.meaning}`).includes(q)))
  const listName = new Map(lists.map((l) => [l.id, l.name]))

  return (
    <div className="card">
      <h2>My words</h2>
      {learned.length === 0 ? (
        <p className="muted">No words yet. The words you meet in your study sessions will show up here.</p>
      ) : (
        <>
          <div className="row spread" style={{ marginBottom: 14 }}>
            <div className="row" role="tablist">
              {(['learning', 'mastered'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>
                  {t === 'learning' ? 'Still learning' : 'Mastered'} ({counts[t]})
                </button>
              ))}
            </div>
            <input type="search" placeholder="Search German or English" value={query}
              onChange={(e) => setQuery(e.target.value)} aria-label="Search my words" />
          </div>

          {shown.length === 0 ? (
            <p className="muted small">
              {q ? 'No words match.' : tab === 'mastered'
                ? 'Nothing mastered yet. A word is mastered once you can recognise it, type it and say it, each with a review gap of 21 days or more.'
                : 'Nothing in progress right now.'}
            </p>
          ) : (
            <table>
              <thead>
                <tr><th>German</th><th>Meaning</th>{tab === 'learning' && <th>Solid so far</th>}{lists.length > 1 && <th>List</th>}</tr>
              </thead>
              <tbody>
                {shown.map(({ word, solid }) => (
                  <tr key={word.id}>
                    <td>
                      <b>{word.article ? `${word.article} ` : ''}{word.german}</b>
                      {word.plural && <span className="muted">, die {word.plural}</span>}
                    </td>
                    <td>{word.meaning}</td>
                    {tab === 'learning' && (
                      <td className="skills">
                        {SKILLS.map((s) => (
                          <span key={s} className={`skill${solid.has(s) ? ' solid' : ''}`}
                            title={solid.has(s) ? `${SKILL_LABEL[s]}: solid` : `${SKILL_LABEL[s]}: still practising`}>
                            {SKILL_LABEL[s]}
                          </span>
                        ))}
                      </td>
                    )}
                    {lists.length > 1 && <td className="small muted">{listName.get(word.listId)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  )
}
