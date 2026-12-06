import { useMemo, useState } from 'react'
import { addWords, createList, deleteList, deleteWord, renameList, updateWord } from '../db'
import { CSV_TEMPLATE, parseWordCsv, wordsToCsv, type CsvRowError } from '../lib/csv'
import { downloadText } from '../lib/download'
import { loose } from '../lib/normalize'
import { listStats } from '../lib/stats'
import type { Article, Word, WordInput, WordList } from '../lib/types'
import { ProgressBar } from './ProgressBar'
import { useListData } from './useListData'

interface Props {
  lists: WordList[]
  activeListId?: number
  onChanged(): Promise<void>
  onStudy(id: number): void
}

export default function Lists({ lists, activeListId, onChanged, onStudy }: Props) {
  const [openId, setOpenId] = useState<number | undefined>(activeListId ?? lists[0]?.id)
  const [newName, setNewName] = useState('')
  const open = lists.find((l) => l.id === openId)

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    const id = await createList(newName)
    setNewName('')
    await onChanged()
    setOpenId(id)
  }

  return (
    <>
      <div className="card">
        <h2>Word lists</h2>
        {lists.length === 0 && <p className="muted">No lists yet. Import a CSV below or create an empty list.</p>}
        {lists.length > 0 && (
          <div className="row" style={{ marginBottom: 14 }}>
            {lists.map((l) => (
              <button key={l.id} aria-current={l.id === openId ? 'true' : undefined}
                className={l.id === openId ? 'primary' : ''} onClick={() => setOpenId(l.id)}>
                {l.name}{l.id === activeListId ? ' ★' : ''}
              </button>
            ))}
          </div>
        )}
        <form className="row" onSubmit={create}>
          <input type="text" placeholder="New list name" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="New list name" />
          <button type="submit">Create list</button>
        </form>
      </div>

      <ImportCsv lists={lists} onImported={async (id) => { await onChanged(); setOpenId(id) }} />

      {open && (
        <ListDetail
          key={open.id}
          list={open}
          isActive={open.id === activeListId}
          onStudy={() => onStudy(open.id!)}
          onChanged={onChanged}
          onDeleted={async () => { setOpenId(undefined); await onChanged() }}
        />
      )}
    </>
  )
}

// ---------------------------------------------------------------------------

function ImportCsv({ lists, onImported }: {
  lists: WordList[]; onImported(listId: number): Promise<void>
}) {
  const [file, setFile] = useState<File | null>(null)
  const [target, setTarget] = useState<string>('new')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ added: number; skipped: number; errors: CsvRowError[]; listName: string } | null>(null)
  const [fatal, setFatal] = useState('')

  const run = async () => {
    if (!file) return
    setBusy(true)
    setResult(null)
    setFatal('')
    try {
      const { words, errors } = parseWordCsv(await file.text())
      if (!words.length) {
        setFatal(errors.length ? 'No words could be imported.' : 'The file has no word rows.')
        setResult({ added: 0, skipped: 0, errors, listName: '' })
        return
      }
      const listId = target === 'new' ? await createList(file.name.replace(/\.csv$/i, '')) : Number(target)
      const { added, skipped } = await addWords(listId, words)
      const listName = target === 'new' ? file.name.replace(/\.csv$/i, '') : lists.find((l) => l.id === listId)?.name ?? ''
      setResult({ added, skipped, errors, listName })
      await onImported(listId)
    } catch (e) {
      setFatal((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card plain">
      <h3>Import words from a CSV file</h3>
      <p className="small muted">
        Columns: <code>german, article, plural, meaning, example, notes</code>. Only <code>german</code> and <code>meaning</code> are required.{' '}
        <button className="link" onClick={() => downloadText('wortschatz-template.csv', CSV_TEMPLATE, 'text/csv')}>Download a template</button>
      </p>
      <div className="row">
        <input type="file" accept=".csv,text/csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setFatal('') }} aria-label="CSV file" />
        <label className="row" style={{ gap: 6 }}>
          into
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Import into">
            <option value="new">a new list</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <button className="primary" disabled={!file || busy} onClick={run}>{busy ? 'Importing…' : 'Import'}</button>
      </div>
      {fatal && <p className="notice bad">{fatal}</p>}
      {result && result.added + result.skipped > 0 && (
        <p className="notice">
          Added {result.added} word{result.added === 1 ? '' : 's'} to “{result.listName}”.
          {result.skipped ? ` Skipped ${result.skipped} already in the list.` : ''}
          {result.errors.length ? ` ${result.errors.length} row${result.errors.length === 1 ? '' : 's'} had problems:` : ''}
        </p>
      )}
      {result && result.errors.length > 0 && (
        <ul className="errors">
          {result.errors.slice(0, 100).map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
          {result.errors.length > 100 && <li>…and {result.errors.length - 100} more.</li>}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

const EMPTY: WordInput = { german: '', article: '', plural: '', meaning: '', example: '', notes: '' }
const PAGE = 50

function ListDetail({ list, isActive, onStudy, onChanged, onDeleted }: {
  list: WordList; isActive: boolean; onStudy(): void; onChanged(): Promise<void>; onDeleted(): Promise<void>
}) {
  const { data, reload } = useListData(list.id)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [name, setName] = useState(list.name)

  const stats = useMemo(() => (data ? listStats(data.words, data.cards) : undefined), [data])
  const matches = useMemo(() => {
    if (!data) return []
    const q = loose(query.trim())
    if (!q) return data.words
    return data.words.filter((w) => loose(`${w.article} ${w.german} ${w.meaning}`).includes(q))
  }, [data, query])

  if (!data || !stats) return null

  const saveName = async () => {
    if (name.trim() && name !== list.name) {
      await renameList(list.id!, name)
      await onChanged()
    }
  }
  const remove = async () => {
    if (!confirm(`Delete the list “${list.name}” with its ${data.words.length} words and all your progress on them? This can't be undone.`)) return
    await deleteList(list.id!)
    await onDeleted()
  }
  const exportCsv = () => downloadText(`${list.name}.csv`, wordsToCsv(data.words), 'text/csv')

  return (
    <div className="card">
      <div className="row spread">
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="List name" style={{ fontWeight: 700, fontSize: '1.1rem' }} />
        <div className="row">
          {isActive ? <span className="small muted">★ Studying this list</span> : <button className="primary" onClick={onStudy}>Study this list</button>}
        </div>
      </div>
      <div style={{ margin: '16px 0' }}><ProgressBar stats={stats} /></div>

      <div className="row spread" style={{ marginBottom: 10 }}>
        <input type="search" placeholder="Search German or English" value={query}
          onChange={(e) => { setQuery(e.target.value); setShown(PAGE) }} aria-label="Search words" />
        <div className="row">
          <button onClick={() => setEditing('new')}>+ Add word</button>
          <button onClick={exportCsv} disabled={!data.words.length}>Export CSV</button>
          <button className="danger" onClick={remove}>Delete list</button>
        </div>
      </div>

      {editing === 'new' && (
        <WordForm initial={EMPTY} onCancel={() => setEditing(null)} onSave={async (w) => {
          const { added } = await addWords(list.id!, [w])
          if (!added) return 'That word is already in this list.'
          setEditing(null)
          await reload()
        }} />
      )}

      <table>
        <thead>
          <tr><th>German</th><th>Meaning</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          {matches.slice(0, shown).map((w) =>
            editing === w.id ? (
              <tr key={w.id}><td colSpan={4}>
                <WordForm initial={w} onCancel={() => setEditing(null)} onSave={async (input) => {
                  await updateWord(w.id!, input)
                  setEditing(null)
                  await reload()
                }} onDelete={async () => {
                  if (!confirm(`Delete “${w.german}” and your progress on it?`)) return
                  await deleteWord(w.id!)
                  setEditing(null)
                  await reload()
                }} />
              </td></tr>
            ) : (
              <WordRow key={w.id} word={w} status={stats.statusById.get(w.id!) ?? 'new'} onEdit={() => setEditing(w.id!)} />
            ),
          )}
        </tbody>
      </table>
      {matches.length === 0 && <p className="muted small" style={{ marginTop: 10 }}>No words{query ? ' match' : ' yet'}.</p>}
      {matches.length > shown && (
        <div className="actions">
          <span className="small muted">Showing {shown} of {matches.length}</span>
          <button onClick={() => setShown((n) => n + PAGE * 4)}>Show more</button>
        </div>
      )}
    </div>
  )
}

function WordRow({ word, status, onEdit }: { word: Word; status: string; onEdit(): void }) {
  return (
    <tr>
      <td>
        <b>{word.article ? `${word.article} ` : ''}{word.german}</b>
        {word.plural && <span className="muted">, die {word.plural}</span>}
      </td>
      <td>{word.meaning}</td>
      <td><span className={`status ${status}`}>{status}</span></td>
      <td><button className="link" onClick={onEdit}>Edit</button></td>
    </tr>
  )
}

function WordForm({ initial, onSave, onCancel, onDelete }: {
  initial: WordInput
  onSave(w: WordInput): Promise<string | void>
  onCancel(): void
  onDelete?(): void
}) {
  const [w, setW] = useState<WordInput>({
    german: initial.german, article: initial.article, plural: initial.plural,
    meaning: initial.meaning, example: initial.example, notes: initial.notes,
  })
  const [error, setError] = useState('')
  const set = (k: keyof WordInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setW({ ...w, [k]: e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.trim()])) as unknown as WordInput
    if (!clean.german || !clean.meaning) return setError('German word and meaning are required.')
    const err = await onSave(clean)
    if (err) setError(err)
  }

  return (
    <form className="card plain stack" onSubmit={submit} style={{ margin: '8px 0' }}>
      <div className="row">
        <label><span>Article</span>
          <select value={w.article} onChange={set('article')}>
            {(['', 'der', 'die', 'das'] as Article[]).map((a) => <option key={a} value={a}>{a || '—'}</option>)}
          </select>
        </label>
        <label style={{ flex: 2 }}><span>German</span><input type="text" lang="de" value={w.german} onChange={set('german')} autoFocus style={{ width: '100%' }} /></label>
        <label style={{ flex: 1 }}><span>Plural</span><input type="text" lang="de" value={w.plural} onChange={set('plural')} style={{ width: '100%' }} /></label>
      </div>
      <label><span>Meaning (English)</span><input type="text" value={w.meaning} onChange={set('meaning')} style={{ width: '100%' }} /></label>
      <label><span>Example sentence</span><input type="text" lang="de" value={w.example} onChange={set('example')} style={{ width: '100%' }} /></label>
      <label><span>Notes (verb forms, etc.)</span><input type="text" value={w.notes} onChange={set('notes')} style={{ width: '100%' }} /></label>
      {error && <p className="notice bad small">{error}</p>}
      <div className="row">
        <button className="primary" type="submit">Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {onDelete && <button type="button" className="danger" onClick={onDelete} style={{ marginLeft: 'auto' }}>Delete word</button>}
      </div>
    </form>
  )
}
