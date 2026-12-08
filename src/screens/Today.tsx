import { useEffect, useState } from 'react'
import { answerTimes } from '../db'
import { countDue, newWordsLeftToday } from '../lib/queue'
import { describeNextDue } from '../lib/scheduler'
import { listStats } from '../lib/stats'
import { streakStatus } from '../lib/streak'
import type { Settings, WordList } from '../lib/types'
import { CampfireView } from './CampfireView'
import { ProgressBar } from './ProgressBar'
import { useListData } from './useListData'

interface Props {
  lists: WordList[]
  activeList?: WordList
  settings: Settings
  onPickList(id: number): void
  onStart(): void
  onGoToLists(): void
}

export default function Today({ lists, activeList, settings, onPickList, onStart, onGoToLists }: Props) {
  const { data } = useListData(activeList?.id)
  const [times, setTimes] = useState<number[] | null>(null)
  useEffect(() => void answerTimes().then(setTimes), [])
  const now = new Date()
  const streak = times ? streakStatus(times, now) : null
  const due = data ? countDue(data.cards, now) : 0
  const unseen = data ? data.words.filter((w) => w.introducedAt === undefined).length : 0
  const newLeft = data ? Math.min(unseen, newWordsLeftToday(data.words, settings.newPerDay, now)) : 0
  const canStudy = due > 0 || newLeft > 0
  const nextDue = data?.cards.reduce<Date | undefined>((m, c) => (!m || c.fsrs.due < m ? c.fsrs.due : m), undefined)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && canStudy && (e.target as HTMLElement).tagName !== 'SELECT') {
        e.preventDefault()
        onStart()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canStudy, onStart])

  if (!lists.length) {
    return (
      <div className="card">
        <h2>Willkommen!</h2>
        <p>You don't have a word list yet. Import the Goethe B1 CSV, or create your own list.</p>
        <button className="primary" onClick={onGoToLists}>Go to Lists</button>
      </div>
    )
  }

  const stats = data ? listStats(data.words, data.cards) : undefined

  return (
    <>
      {streak && (
        <div className="card streak-card" data-state={streak.state}>
          <CampfireView className="fire-big" state={streak.state} streak={Math.max(1, streak.streak)} />
          <div className="streak-num">{streak.streak}<small>day streak</small></div>
        </div>
      )}

      <div className="card">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>Today</h2>
          {lists.length > 1 && (
            <select value={activeList?.id} onChange={(e) => onPickList(Number(e.target.value))} aria-label="Active list">
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
        </div>
        {lists.length === 1 && <p className="muted" style={{ marginTop: 4 }}>{activeList?.name}</p>}

        <div className="stats">
          <div className="stat"><b>{due}</b><span className="small muted">reviews due</span></div>
          <div className="stat"><b>{newLeft}</b><span className="small muted">new words left today</span></div>
          <div className="stat"><b>{stats?.mastered ?? 0}</b><span className="small muted">words mastered</span></div>
        </div>

        {canStudy ? (
          <button className="primary big" onClick={onStart}>Start studying</button>
        ) : data && data.words.length === 0 ? (
          <p>This list is empty. <button className="link" onClick={onGoToLists}>Add words</button></p>
        ) : (
          <p className="notice">
            All done for today. {nextDue ? `Next review ${describeNextDue(nextDue, now).replace('again ', '')}.` : ''}
          </p>
        )}
      </div>

      {stats && stats.total > 0 && (
        <div className="card plain">
          <h3>Progress on {activeList?.name}</h3>
          <ProgressBar stats={stats} />
          <p className="small muted" style={{ marginTop: 12, marginBottom: 0 }}>
            A word counts as mastered when you can recognise it, type it and say it, each with a review gap of 21 days or more.
          </p>
        </div>
      )}
    </>
  )
}
