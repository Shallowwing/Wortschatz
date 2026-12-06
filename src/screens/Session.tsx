import { useEffect, useMemo, useRef, useState } from 'react'
import type { Grade } from 'ts-fsrs'
import { db, introduceWord, recordReview } from '../db'
import { clozeExample, fullForm, pickDistractors, shuffled } from '../lib/content'
import { fullAnswer, gradeTyped, speechMatches, type TypedGrade } from '../lib/normalize'
import { countDue, pickNext, type NextItem } from '../lib/queue'
import { describeNextDue, Rating, ratingForTyped } from '../lib/scheduler'
import { hasSpeechRecognition, listenOnce, speak } from '../lib/speech'
import type { Settings, SkillCard, Word, WordList } from '../lib/types'
import { useKeys } from './useKeys'

interface Props {
  list: WordList
  settings: Settings
  onExit(): void
}

/** What every exercise card gets. */
interface CardProps {
  word: Word
  voiceURI?: string
  /** Save a rating; resolves with the card's new due date. */
  rate(rating: Grade, answer: string): Promise<Date>
  onContinue(): void
}

export default function Session({ list, settings, onExit }: Props) {
  const [words, setWords] = useState<Word[] | null>(null)
  const [cards, setCards] = useState<SkillCard[]>([])
  const [item, setItem] = useState<NextItem | null>(null)
  const [step, setStep] = useState(0)
  const [finished, setFinished] = useState(0)
  const latest = useRef({ words: [] as Word[], cards: [] as SkillCard[], lastCardId: undefined as number | undefined })

  const choose = () => {
    const { words: w, cards: c, lastCardId } = latest.current
    const now = new Date()
    // Don't show the card just answered straight away if anything else is available.
    let next = pickNext({ cards: c.filter((x) => x.id !== lastCardId), words: w, newPerDay: settings.newPerDay, now })
    if (next.kind === 'done') next = pickNext({ cards: c, words: w, newPerDay: settings.newPerDay, now })
    setItem(next)
    setStep((s) => s + 1)
  }

  useEffect(() => {
    void (async () => {
      const [w, c] = await Promise.all([
        db.words.where('listId').equals(list.id!).sortBy('id'),
        db.cards.where('listId').equals(list.id!).toArray(),
      ])
      latest.current = { words: w, cards: c, lastCardId: undefined }
      setWords(w)
      setCards(c)
      choose()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.id])

  const wordById = useMemo(() => new Map((words ?? []).map((w) => [w.id!, w])), [words])

  useKeys((k) => {
    if (k === 'Escape') return void onExit()
  })

  if (!words || !item) return null

  const continueOn = () => {
    setFinished((n) => n + 1)
    choose()
  }

  const meet = async (word: Word) => {
    const now = new Date()
    const newCards = await introduceWord(word, now)
    const w = latest.current.words.map((x) => (x.id === word.id ? { ...x, introducedAt: now.getTime() } : x))
    const c = [...latest.current.cards, ...newCards]
    latest.current = { words: w, cards: c, lastCardId: undefined }
    setWords(w)
    setCards(c)
    choose()
  }

  const rateFor = (card: SkillCard) => async (rating: Grade, answer: string) => {
    const updated = await recordReview(card, rating, answer)
    const c = latest.current.cards.map((x) => (x.id === card.id ? updated : x))
    latest.current = { ...latest.current, cards: c, lastCardId: card.id }
    setCards(c)
    return updated.fsrs.due
  }

  const now = new Date()
  const due = countDue(cards, now)

  return (
    <>
      <div className="session-head">
        <button onClick={onExit}>← End session <kbd>Esc</kbd></button>
        <span className="small muted">{finished} done · {due} due · {list.name}</span>
      </div>

      {item.kind === 'done' && (
        <div className="card">
          <h2>Fertig! 🎉</h2>
          <p>
            {finished ? `You finished ${finished} card${finished === 1 ? '' : 's'}. ` : ''}
            Nothing else is due right now.
            {item.nextDue ? ` Next review ${describeNextDue(item.nextDue, now).replace('again ', '')}.` : ''}
          </p>
          <button className="primary" onClick={onExit}>Back to Today</button>
        </div>
      )}

      {item.kind === 'meet' && <MeetCard key={step} word={item.word} voiceURI={settings.voiceURI} onDone={() => meet(item.word)} />}

      {item.kind === 'review' && (() => {
        const word = wordById.get(item.card.wordId)
        if (!word) return null
        const props: CardProps = { word, voiceURI: settings.voiceURI, rate: rateFor(item.card), onContinue: continueOn }
        if (item.card.skill === 'recognize') return <RecognizeCard key={step} {...props} pool={words} />
        if (item.card.skill === 'type') return <TypeCard key={step} {...props} />
        return <SpeakCard key={step} {...props} />
      })()}
    </>
  )
}

// ---------------------------------------------------------------------------

function Speaker({ text, voiceURI }: { text: string; voiceURI?: string }) {
  return (
    <button className="speaker" title="Play audio" aria-label="Play audio" onClick={() => speak(text, voiceURI)}>🔊</button>
  )
}

function WordDetails({ word, voiceURI }: { word: Word; voiceURI?: string }) {
  return (
    <>
      <div className="word">
        {fullForm(word)} <Speaker text={fullAnswer(word.article, word.german)} voiceURI={voiceURI} />
      </div>
      <div className="meaning">{word.meaning}</div>
      {word.notes && <div className="small muted">{word.notes}</div>}
      {word.example && (
        <div className="example">
          {word.example} <Speaker text={word.example} voiceURI={voiceURI} />
        </div>
      )}
    </>
  )
}

function NextDue({ due }: { due: Date | null }) {
  return due ? <div className="next-due">Comes back {describeNextDue(due, new Date()).replace('again ', '')}.</div> : null
}

function MeetCard({ word, voiceURI, onDone }: { word: Word; voiceURI?: string; onDone(): void }) {
  useEffect(() => speak(fullAnswer(word.article, word.german), voiceURI), [word, voiceURI])
  useKeys((k) => {
    if (k === 'Enter') { void onDone(); return true }
  })
  return (
    <div className="card">
      <div className="skill-tag">New word</div>
      <WordDetails word={word} voiceURI={voiceURI} />
      <div className="actions">
        <button className="primary" onClick={onDone}>Got it, let's practise <kbd>Enter</kbd></button>
      </div>
    </div>
  )
}

function RecognizeCard({ word, voiceURI, rate, onContinue, pool }: CardProps & { pool: Word[] }) {
  const options = useMemo(() => shuffled([word.meaning, ...pickDistractors(word, pool)]), [word, pool])
  const [picked, setPicked] = useState<number | null>(null)
  const [due, setDue] = useState<Date | null>(null)
  useEffect(() => speak(fullAnswer(word.article, word.german), voiceURI), [word, voiceURI])

  const choose = async (i: number) => {
    if (picked !== null || i >= options.length) return
    setPicked(i)
    const right = options[i] === word.meaning
    setDue(await rate(right ? Rating.Good : Rating.Again, options[i]))
  }
  useKeys((k) => {
    if (/^[1-4]$/.test(k)) { void choose(Number(k) - 1); return true }
    if (k === 'Enter' && due) { void onContinue(); return true }
  })

  const right = picked !== null && options[picked] === word.meaning
  return (
    <div className="card">
      <div className="skill-tag">Recognise · what does it mean?</div>
      <div className="word">
        {word.article ? `${word.article} ${word.german}` : word.german}{' '}
        <Speaker text={fullAnswer(word.article, word.german)} voiceURI={voiceURI} />
      </div>
      <div className="choices">
        {options.map((o, i) => {
          const cls = picked === null ? '' : o === word.meaning ? 'correct' : i === picked ? 'wrong' : ''
          return (
            <button key={o} className={`choice ${cls}`} onClick={() => choose(i)} disabled={picked !== null && !cls}>
              <kbd>{i + 1}</kbd> {o}
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <div className={`feedback ${right ? '' : 'wrong'}`}>
          <div className="verdict">{right ? 'Richtig!' : 'Not quite.'}</div>
          <div>{fullForm(word)}{word.notes ? ` · ${word.notes}` : ''}</div>
          {word.example && <div className="example">{word.example}</div>}
          <NextDue due={due} />
        </div>
      )}
      {due && (
        <div className="actions">
          <button className="primary" onClick={onContinue} autoFocus>Continue <kbd>Enter</kbd></button>
        </div>
      )}
    </div>
  )
}

const UMLAUTS = ['ä', 'ö', 'ü', 'ß']

function TypeCard({ word, voiceURI, rate, onContinue }: CardProps) {
  const [typed, setTyped] = useState('')
  const [grade, setGrade] = useState<TypedGrade | null>(null)
  const [due, setDue] = useState<Date | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (grade || !typed.trim()) return
    const g = gradeTyped(word.article, word.german, typed)
    setGrade(g)
    speak(fullAnswer(word.article, word.german), voiceURI)
    setDue(await rate(ratingForTyped(g.result), typed))
  }
  const insert = (ch: string) => {
    const el = input.current
    if (!el) return
    const [s, end] = [el.selectionStart ?? typed.length, el.selectionEnd ?? typed.length]
    setTyped(typed.slice(0, s) + ch + typed.slice(end))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(s + 1, s + 1)
    })
  }
  useKeys((k) => {
    if (k === 'Enter' && due) { void onContinue(); return true }
  })

  const verdict = grade && { correct: 'Richtig!', almost: 'Almost!', wrong: 'Not quite.' }[grade.result]
  return (
    <div className="card">
      <div className="skill-tag">Type it in German</div>
      <div className="meaning">{word.meaning}</div>
      {word.example && <div className="example">{grade ? word.example : clozeExample(word.example, word.german)}</div>}
      <form onSubmit={submit}>
        <input
          ref={input}
          className="answer-input"
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          disabled={!!grade}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          lang="de"
          placeholder={word.article ? 'der / die / das + word' : 'German word'}
          aria-label="Your answer"
        />
        {!grade && (
          <div className="row spread">
            <div className="umlauts">
              {UMLAUTS.map((u) => <button type="button" key={u} onClick={() => insert(u)}>{u}</button>)}
            </div>
            <button className="primary" type="submit" disabled={!typed.trim()}>Check <kbd>Enter</kbd></button>
          </div>
        )}
      </form>
      {grade && (
        <div className={`feedback ${grade.result === 'correct' ? '' : grade.result}`}>
          <div className="verdict">{verdict}</div>
          <div>
            {fullForm(word)} <Speaker text={grade.expected} voiceURI={voiceURI} />
            {word.notes ? <span className="small muted"> · {word.notes}</span> : null}
          </div>
          {grade.result !== 'correct' && (
            <div className="small">You typed: <b>{typed}</b></div>
          )}
          {grade.issues.length > 0 && grade.result !== 'correct' && (
            <ul className="small">{grade.issues.map((i) => <li key={i}>{i}</li>)}</ul>
          )}
          <NextDue due={due} />
        </div>
      )}
      {due && (
        <div className="actions">
          <button className="primary" onClick={onContinue} autoFocus>Continue <kbd>Enter</kbd></button>
        </div>
      )}
    </div>
  )
}

type SpeakPhase =
  | { k: 'ready' }
  | { k: 'listening' }
  | { k: 'miss'; heard: string[] }
  | { k: 'revealed' } // self-grading fallback
  | { k: 'rated'; ok: boolean; heard?: string[] }

/** Set once the mic fails (blocked, offline…) so later cards go straight to self-checking. */
let micUnavailable = false

function SpeakCard({ word, voiceURI, rate, onContinue }: CardProps) {
  const [canListen, setCanListen] = useState(hasSpeechRecognition() && !micUnavailable)
  const [phase, setPhase] = useState<SpeakPhase>({ k: 'ready' })
  const [error, setError] = useState('')
  const [due, setDue] = useState<Date | null>(null)
  const stopRef = useRef<() => void>(() => {})
  useEffect(() => () => stopRef.current(), [])

  const answer = fullAnswer(word.article, word.german)

  const finish = async (rating: Grade, said: string, ok: boolean, heard?: string[]) => {
    setPhase({ k: 'rated', ok, heard })
    setDue(await rate(rating, said))
  }

  const listen = async () => {
    setError('')
    setPhase({ k: 'listening' })
    const l = listenOnce()
    stopRef.current = l.stop
    try {
      const heard = await l.result
      if (speechMatches(word.german, heard)) {
        speak(answer, voiceURI)
        await finish(Rating.Good, heard[0] ?? '', true, heard)
      } else {
        speak(answer, voiceURI)
        setPhase({ k: 'miss', heard })
      }
    } catch (e) {
      setError((e as Error).message)
      if (/blocked|not supported|internet|microphone/i.test((e as Error).message)) {
        micUnavailable = true
        setCanListen(false)
      }
      setPhase({ k: 'ready' })
    }
  }

  const reveal = () => {
    speak(answer, voiceURI)
    setPhase({ k: 'revealed' })
  }

  useKeys((k) => {
    if (phase.k === 'ready' && k === 'Enter') { void (canListen ? listen() : reveal()); return true }
    if (phase.k === 'miss') {
      if (k === 'r' || k === 'Enter') { void listen(); return true }
      if (k === '1') { void finish(Rating.Hard, phase.heard[0] ?? '', true, phase.heard); return true }
      if (k === '2') { void finish(Rating.Again, phase.heard[0] ?? '', false, phase.heard); return true }
    }
    if (phase.k === 'revealed') {
      if (k === '1') { void finish(Rating.Good, '(self-graded)', true); return true }
      if (k === '2') { void finish(Rating.Hard, '(self-graded)', true); return true }
      if (k === '3') { void finish(Rating.Again, '(self-graded)', false); return true }
    }
    if (phase.k === 'rated' && due && k === 'Enter') { void onContinue(); return true }
  })

  const heardText = (h?: string[]) => (h && h.length ? `“${h[0]}”` : 'nothing')

  return (
    <div className="card">
      <div className="skill-tag">Say it in German</div>
      <div className="meaning">{word.meaning}</div>
      {word.example && (
        <div className="example">{phase.k === 'ready' || phase.k === 'listening' ? clozeExample(word.example, word.german) : word.example}</div>
      )}
      {error && <p className="notice bad small">{error}{!canListen && ' Switched to say-it-yourself mode.'}</p>}

      {phase.k === 'ready' && (
        <div className="actions">
          {canListen ? (
            <button className="primary mic" onClick={listen}>🎤 Speak <kbd>Enter</kbd></button>
          ) : (
            <>
              <span className="small muted">Say it out loud, then check yourself.</span>
              <button className="primary" onClick={reveal}>Reveal <kbd>Enter</kbd></button>
            </>
          )}
        </div>
      )}
      {phase.k === 'listening' && (
        <div className="actions">
          <span className="listening">🎤 Listening… say <i>{word.article ? 'der/die/das + word' : 'the word'}</i></span>
          <button onClick={() => stopRef.current()}>Stop</button>
        </div>
      )}
      {phase.k === 'miss' && (
        <>
          <div className="feedback almost">
            <div className="verdict">I heard {heardText(phase.heard)}</div>
            <div>The answer: {fullForm(word)} <Speaker text={answer} voiceURI={voiceURI} /></div>
          </div>
          <div className="actions">
            <button className="primary" onClick={listen}>Try again <kbd>R</kbd></button>
            <button onClick={() => finish(Rating.Hard, phase.heard[0] ?? '', true, phase.heard)}>I said it right <kbd>1</kbd></button>
            <button className="danger" onClick={() => finish(Rating.Again, phase.heard[0] ?? '', false, phase.heard)}>I got it wrong <kbd>2</kbd></button>
          </div>
        </>
      )}
      {phase.k === 'revealed' && (
        <>
          <div className="feedback">
            <div>{fullForm(word)} <Speaker text={answer} voiceURI={voiceURI} /></div>
          </div>
          <div className="actions">
            <span className="small muted">Did you say it right?</span>
            <button className="primary" onClick={() => finish(Rating.Good, '(self-graded)', true)}>Yes <kbd>1</kbd></button>
            <button onClick={() => finish(Rating.Hard, '(self-graded)', true)}>Mostly <kbd>2</kbd></button>
            <button className="danger" onClick={() => finish(Rating.Again, '(self-graded)', false)}>No <kbd>3</kbd></button>
          </div>
        </>
      )}
      {phase.k === 'rated' && (
        <>
          <div className={`feedback ${phase.ok ? '' : 'wrong'}`}>
            <div className="verdict">{phase.ok ? 'Gut gesagt!' : 'Keep practising.'}</div>
            {phase.heard && <div className="small">I heard {heardText(phase.heard)}</div>}
            <div>{fullForm(word)} <Speaker text={answer} voiceURI={voiceURI} /></div>
            <NextDue due={due} />
          </div>
          {due && (
            <div className="actions">
              <button className="primary" onClick={onContinue} autoFocus>Continue <kbd>Enter</kbd></button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
