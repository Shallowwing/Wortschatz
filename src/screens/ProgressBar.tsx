import type { ListStats } from '../lib/stats'

export function ProgressBar({ stats }: { stats: Pick<ListStats, 'total' | 'new' | 'learning' | 'mastered'> }) {
  const pct = (n: number) => (stats.total ? (n / stats.total) * 100 : 0)
  return (
    <>
      <div className="bar" role="img" aria-label={`${stats.mastered} mastered, ${stats.learning} learning, ${stats.new} new`}>
        <div className="mastered" style={{ width: `${pct(stats.mastered)}%` }} />
        <div className="learning" style={{ width: `${pct(stats.learning)}%` }} />
      </div>
      <div className="legend">
        <span><span className="dot" style={{ background: 'var(--primary)' }} />{stats.mastered} mastered</span>
        <span><span className="dot" style={{ background: '#8FAE98' }} />{stats.learning} learning</span>
        <span><span className="dot" style={{ background: 'var(--accent)' }} />{stats.new} new</span>
        <span>of {stats.total}</span>
      </div>
    </>
  )
}
