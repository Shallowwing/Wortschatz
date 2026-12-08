import { useMemo, useRef, useState } from 'react'
import { addWords, createList, deleteList, deleteWord, renameList, updateWord } from '../db'
import { CSV_TEMPLATE, parseWordCsv, wordsToCsv, type CsvRowError } from '../lib/csv'
import { downloadText } from '../lib/download'
import { loose } from '../lib/normalize'
import { listStats } from '../lib/stats'
import { WORD_TYPES, type Article, type Word, type WordInput, type WordList } from '../lib/types'
import { wordType } from '../lib/content'
import { ProgressBar } from './ProgressBar'
import { useListData } from './useListData'

interface Props {
  lists: WordList[]
  activeListId?: number
  onChanged(): Promise<void>
  onStudy(id: number): void
}

export default function Lists({ lists, activeListId, onChanged, onStudy }: Props) {
  // nothing is expanded until a list is picked
  const [openId, setOpenId] = useState<number | undefined>()
  const [adding, setAdding] = useState(lists.length === 0)
  const open = lists.find((l) => l.id === openId)

  const opened = async (id: number) => {
    await onChanged()
    setAdding(false)
    setOpenId(id)
  }

  return (
    <>
      <div className="card">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>Word lists</h2>
          {!adding && <button onClick={() => setAdding(true)}>+ Add list</button>}
        </div>
        {lists.length > 0 && (
          <div className="row" style={{ marginTop: 14 }}>
            {lists.map((l) => (
              <button key={l.id} aria-expanded={l.id === openId}
                className={l.id === openId ? 'primary' : ''} onClick={() => setOpenId(l.id === openId ? undefined : l.id)}>
                {l.name}{l.id === activeListId ? ' ★' : ''}
              </button>
            ))}
          </div>
        )}
        {adding && <AddList canCancel={lists.length > 0} onCancel={() => setAdding(false)} onCreated={opened} />}
      </div>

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

function AddList({ canCancel, onCancel, onCreated }: { canCancel: boolean; onCancel(): void; onCreated(id: number): Promise<void> }) {
  const [name, setName] = useState('')
  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    await onCreated(await createList(name))
  }
  return (
    <div className="add-list">
      <form className="row" onSubmit={create}>
        <input type="text" placeholder="New list name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New list name" autoFocus />
        <button type="submit" className="primary">Create list</button>
        {canCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </form>
      <div className="row small muted" style={{ marginTop: 10 }}>
        or make a list from a file: <ImportCsv onImported={onCreated} />
        <button className="link" onClick={() => downloadText('wortschatz-template.csv', CSV_TEMPLATE, 'text/csv')}>CSV template</button>
      </div>
    </div>
  )
}

/**
 * A single "Import CSV" button. Picking a file imports it straight away: into `listId`,
 * or into a new list named after the file. The result shows next to the button.
 */
function ImportCsv({ listId, onImported }: { listId?: number; onImported(listId: number): Promise<void> }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean; errors?: CsvRowError[] } | null>(null)

  const run = async (file: File) => {
    setBusy(true)
    setMsg(null)
    try {
      const { words, errors } = parseWordCsv(await file.text())
      if (!words.length) return setMsg({ text: errors.length ? 'No words could be imported.' : 'The file has no word rows.', bad: true, errors })
      const id = listId ?? (await createList(file.name.replace(/\.csv$/i, '')))
      const { added, updated } = await addWords(id, words)
      const parts = [`Added ${added} word${added === 1 ? '' : 's'}`]
      if (updated) parts.push(`updated ${updated} (progress kept)`)
      if (errors.length) parts.push(`${errors.length} row${errors.length === 1 ? '' : 's'} skipped`)
      setMsg({ text: parts.join(', ') + '.', errors })
      await onImported(id)
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <>
      <input ref={input} type="file" accept=".csv,text/csv" hidden aria-label="CSV file"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f) }} />
      <button disabled={busy} onClick={() => input.current?.click()}
        title="CSV columns: german, article, plural, meaning, example, notes, type, example_en. Words already in the list get their details updated and keep their progress.">
        {busy ? 'Importing…' : 'Import CSV'}
      </button>
      {msg && <span className={`small ${msg.bad ? 'bad-text' : 'muted'}`}>{msg.text}</span>}
      {msg?.errors && msg.errors.length > 0 && (
        <ul className="errors" style={{ flexBasis: '100%' }}>
          {msg.errors.slice(0, 100).map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
          {msg.errors.length > 100 && <li>…and {msg.errors.length - 100} more.</li>}
        </ul>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------

const EMPTY: WordInput = { german: '', article: '', plural: '', meaning: '', example: '', notes: '', type: '', exampleEn: '' }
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
          <ImportCsv listId={list.id} onImported={async () => { await reload(); await onChanged() }} />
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
          <tr><th>German</th><th>Type</th><th>Meaning</th><th>Status</th><th /></tr>
        </thead>
        <tbody>
          {matches.slice(0, shown).map((w) =>
            editing === w.id ? (
              <tr key={w.id}><td colSpan={5}>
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
      <td className="small muted" style={{ textTransform: 'capitalize' }}>{wordType(word)}</td>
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
    type: initial.type ?? '', exampleEn: initial.exampleEn ?? '',
  })
  const [error, setError] = useState('')
  const set = (k: keyof WordInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setW({ ...w, [k]: e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, (v ?? '').trim()])) as unknown as WordInput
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
      <label><span>Word type</span>
        <select value={w.type} onChange={set('type')}>
          <option value="">— (guess)</option>
          {WORD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label><span>Example sentence</span><input type="text" lang="de" value={w.example} onChange={set('example')} style={{ width: '100%' }} /></label>
      <label><span>Example in English</span><input type="text" value={w.exampleEn} onChange={set('exampleEn')} style={{ width: '100%' }} /></label>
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
