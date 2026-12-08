import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Grade } from 'ts-fsrs'
import { answerTimes, db, introduceWord, recordReview } from '../db'
import { genderOf, headword, pickDistractors, shuffled, wordType } from '../lib/content'
import { fullAnswer, gradeTyped, speechMatches, type TypedGrade } from '../lib/normalize'
import { estimateRemaining, pickNext, type NextItem } from '../lib/queue'
import { describeNextDue, Rating, ratingForTyped } from '../lib/scheduler'
import { celebrate } from '../lib/celebrate'
import { crackle } from '../lib/campfire'
import { DAILY_GOAL, streakStatus } from '../lib/streak'
import { hasSpeechRecognition, listenOnce, speak } from '../lib/speech'
import type { Settings, SkillCard, Word, WordList } from '../lib/types'
import { CampfireView } from './CampfireView'
import { useKeys } from './useKeys'

interface Props {
  list: WordList
  settings: Settings
  onExit(): void
}

/** Seconds per step assumed until there is enough of this session to measure. */
const DEFAULT_STEP_SECONDS = 15

function timeLeftText(seconds: number): string {
  if (seconds <= 0) return 'finished'
  if (seconds < 60) return 'less than a minute left'
  const min = Math.round(seconds / 60)
  return `about ${min} min left`
}

/** How far into the session you are, and roughly how long is left. */
function SessionProgress({ listName, done, left, startedAt }: { listName: string; done: number; left: number; startedAt: number }) {
  const total = done + left
  const pct = total ? Math.round((done / total) * 100) : 100
  const measured = done >= 3 ? (Date.now() - startedAt) / 1000 / done : DEFAULT_STEP_SECONDS
  const perStep = Math.min(60, Math.max(5, measured))
  return (
    <div className="session-progress">
      <div
        className="session-bar"
        role="progressbar"
        aria-label="Session progress"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div className="session-bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="session-progress-text">
        <span>{listName} · <b>{done}</b> of {left ? 'about ' : ''}<b>{total}</b> done</span>
        <span>{timeLeftText(left * perStep)}</span>
      </div>
    </div>
  )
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
  const [met, setMet] = useState(0)
  const startedAt = useRef(Date.now())
  // every answer ever given, for the streak fire; null until loaded
  const [times, setTimes] = useState<number[] | null>(null)
  const timesRef = useRef<number[] | null>(null)
  const [flareKey, setFlareKey] = useState(0)
  useEffect(() => {
    void answerTimes().then((t) => {
      timesRef.current = t
      setTimes(t)
    })
  }, [])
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
    setMet((n) => n + 1)
    choose()
  }

  const rateFor = (card: SkillCard) => async (rating: Grade, answer: string) => {
    const now = new Date()
    const updated = await recordReview(card, rating, answer, now)
    if (timesRef.current) {
      const before = streakStatus(timesRef.current, now).today
      timesRef.current = [...timesRef.current, now.getTime()]
      setTimes(timesRef.current)
      // today's goal just reached: fresh sticks on the fire
      if (before === DAILY_GOAL - 1) {
        setFlareKey((k) => k + 1)
        crackle()
      }
    }
    const c = latest.current.cards.map((x) => (x.id === card.id ? updated : x))
    latest.current = { ...latest.current, cards: c, lastCardId: card.id }
    setCards(c)
    return updated.fsrs.due
  }

  const now = new Date()
  const done = finished + met
  const left = item.kind === 'done' ? 0 : estimateRemaining({ cards, words, newPerDay: settings.newPerDay, now })
  const streak = times ? streakStatus(times, now) : null

  return (
    <div className="session">
      <div className="session-head">
        <button onClick={onExit}>← End session</button>
        {streak && (
          <div className="mini-fire" title={`${streak.streak}-day streak`}>
            <CampfireView className="fire-mini" state={streak.state} streak={Math.max(1, streak.streak)} flareKey={flareKey} />
            <span key={flareKey} className={flareKey ? 'bump' : undefined}>{streak.streak}</span>
          </div>
        )}
        <SessionProgress listName={list.name} done={done} left={left} startedAt={startedAt.current} />
      </div>

      <div className="stage">
        {item.kind === 'done' && (
          <div className="card big center">
            <h2 style={{ fontSize: '2rem' }}>Fertig! 🎉</h2>
            <p className="lead">
              {finished ? `You finished ${finished} card${finished === 1 ? '' : 's'}. ` : ''}
              Nothing else is due right now.
              {item.nextDue ? ` Next review ${describeNextDue(item.nextDue, now).replace('again ', '')}.` : ''}
            </p>
            <div className="actions center">
              <button className="primary big" onClick={onExit} autoFocus>Back to Today</button>
            </div>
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
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Shared pieces

function Speaker({ text, voiceURI, label = 'Play audio' }: { text: string; voiceURI?: string; label?: string }) {
  return (
    <button className="speaker" title={label} aria-label={label} onClick={() => speak(text, voiceURI)}>🔊</button>
  )
}

/** "Noun · feminine", "Verb", … Gender is left out when it would give away the article. */
function TypeBadge({ word, hideGender }: { word: Word; hideGender?: boolean }) {
  const type = wordType(word)
  if (!type) return null
  const gender = type === 'noun' && !hideGender ? genderOf(word.article) : ''
  return (
    <span className="badge">
      {type}{gender ? ` · ${gender}` : ''}
    </span>
  )
}

function CardTop({ label, word, hideGender }: { label: string; word: Word; hideGender?: boolean }) {
  return (
    <div className="card-top">
      <span className="skill-tag">{label}</span>
      <TypeBadge word={word} hideGender={hideGender} />
    </div>
  )
}

function Headword({ word, voiceURI }: { word: Word; voiceURI?: string }) {
  return (
    <div className="word">
      {headword(word)} <Speaker text={fullAnswer(word.article, word.german)} voiceURI={voiceURI} />
    </div>
  )
}

/** Example sentence and its English translation. */
function Example({ word, voiceURI }: { word: Word; voiceURI?: string }) {
  if (!word.example) return null
  return (
    <div className="example-block">
      <div className="example">
        {word.example}
        <Speaker text={word.example} voiceURI={voiceURI} label="Play sentence" />
      </div>
      {word.exampleEn && <div className="translation">{word.exampleEn}</div>}
    </div>
  )
}

/** Labelled facts about a word: plural, forms, example. */
function Details({ word, voiceURI, showMeaning, hideExample }: {
  word: Word; voiceURI?: string; showMeaning?: boolean; hideExample?: boolean
}) {
  return (
    <dl className="details">
      {showMeaning && (<><dt>Meaning</dt><dd>{word.meaning}</dd></>)}
      {word.article && (
        <>
          <dt>Plural</dt>
          <dd>{word.plural ? <>die {word.plural}</> : <span className="muted">no plural</span>}</dd>
        </>
      )}
      {word.notes && (<><dt>{wordType(word) === 'verb' ? 'Forms' : 'Notes'}</dt><dd>{word.notes}</dd></>)}
      {word.example && !hideExample && (<><dt>Example</dt><dd><Example word={word} voiceURI={voiceURI} /></dd></>)}
    </dl>
  )
}

/** The answer, shown after every exercise. */
function Answer({ word, voiceURI, verdict, tone, children, due, hideExample }: {
  word: Word; voiceURI?: string; verdict: string; tone: 'good' | 'almost' | 'wrong'; children?: ReactNode; due: Date | null
  /** Leave the example sentence out (the type and say cards stay sentence-free). */
  hideExample?: boolean
}) {
  const verdictRef = useRef<HTMLSpanElement>(null)
  const celebrated = useRef(false)
  useEffect(() => {
    // A correct answer gets a burst of leaves and a rustle — once, even under StrictMode.
    if (tone !== 'good' || celebrated.current || !verdictRef.current) return
    celebrated.current = true
    celebrate(verdictRef.current)
  }, [tone])
  return (
    <div className={`feedback ${tone}`}>
      <div className="feedback-head">
        <span ref={verdictRef} className={`verdict${tone === 'good' ? ' pop' : ''}`}>{verdict}</span>
        {due && <span className="next-due">Comes back {describeNextDue(due, new Date()).replace('again ', '')}</span>}
      </div>
      {children}
      <div className="answer-word">
        {headword(word)} <Speaker text={fullAnswer(word.article, word.german)} voiceURI={voiceURI} />
        <span className="answer-meaning">{word.meaning}</span>
      </div>
      <Details word={word} voiceURI={voiceURI} hideExample={hideExample} />
    </div>
  )
}

function ContinueButton({ onContinue }: { onContinue(): void }) {
  return <button className="primary big" onClick={onContinue} autoFocus>Continue</button>
}

const heardText = (h?: string[]) => (h && h.length ? `“${h[0]}”` : 'nothing')

/** Set once the mic fails (blocked, offline…) so later cards don't keep trying. */
let micUnavailable = false
const canUseMic = () => hasSpeechRecognition() && !micUnavailable
const markMicFailed = (message: string) => {
  if (/blocked|not supported|internet|microphone/i.test(message)) micUnavailable = true
}

// ---------------------------------------------------------------------------
// Meet the word

/** Unscored pronunciation practice on the "new word" card. */
function SayItPractice({ word, voiceURI }: { word: Word; voiceURI?: string }) {
  const [state, setState] = useState<{ k: 'idle' | 'listening' } | { k: 'ok' | 'miss'; heard: string[] } | { k: 'error'; msg: string }>({ k: 'idle' })
  const [mic, setMic] = useState(canUseMic())
  const answer = fullAnswer(word.article, word.german)

  const listen = async () => {
    setState({ k: 'listening' })
    try {
      const heard = await listenOnce().result
      const ok = speechMatches(word.german, heard)
      setState({ k: ok ? 'ok' : 'miss', heard })
      if (!ok) speak(answer, voiceURI)
    } catch (e) {
      const msg = (e as Error).message
      markMicFailed(msg)
      setMic(canUseMic())
      setState({ k: 'error', msg })
    }
  }

  useKeys((k) => {
    if ((k === 's' || k === 'S') && mic && state.k !== 'listening') { void listen(); return true }
  })

  return (
    <div className="practice">
      <div className="practice-title">Now say it</div>
      {mic ? (
        <div className="row">
          <button className="mic" onClick={listen} disabled={state.k === 'listening'}>
            {state.k === 'listening' ? <span className="listening">🎤 Listening…</span> : <>🎤 Say “{answer}”</>}
          </button>
          {state.k === 'ok' && <span className="good-text">✓ Sounds right! I heard {heardText(state.heard)}</span>}
          {state.k === 'miss' && <span className="almost-text">I heard {heardText(state.heard)}. Listen and try again.</span>}
        </div>
      ) : (
        <div className="row">
          <span className="muted">Say “{answer}” out loud, then compare:</span>
          <button onClick={() => speak(answer, voiceURI)}>🔊 Play it</button>
        </div>
      )}
      {state.k === 'error' && <p className="small muted" style={{ margin: '8px 0 0' }}>{state.msg}</p>}
    </div>
  )
}

function MeetCard({ word, voiceURI, onDone }: { word: Word; voiceURI?: string; onDone(): void }) {
  useEffect(() => speak(fullAnswer(word.article, word.german), voiceURI), [word, voiceURI])
  useKeys((k) => {
    if (k === 'Enter') { onDone(); return true }
  })
  return (
    <div className="card big">
      <CardTop label="New word" word={word} />
      <Headword word={word} voiceURI={voiceURI} />
      <div className="meaning">{word.meaning}</div>
      <Details word={word} voiceURI={voiceURI} />
      <SayItPractice word={word} voiceURI={voiceURI} />
      <div className="actions">
        <button className="primary big" onClick={onDone}>Got it, let's practise</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Recognise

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
    if (k === 'Enter' && due) { onContinue(); return true }
  })

  const right = picked !== null && options[picked] === word.meaning
  return (
    <div className="card big">
      <CardTop label="What does it mean?" word={word} />
      <div className="center"><Headword word={word} voiceURI={voiceURI} /></div>
      <div className="choices">
        {options.map((o, i) => {
          const cls = picked === null ? '' : o === word.meaning ? 'correct' : i === picked ? 'wrong' : ''
          return (
            <button key={o} className={`choice ${cls}`} onClick={() => choose(i)} disabled={picked !== null && !cls}>
              <span>{o}</span>
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <Answer word={word} voiceURI={voiceURI} verdict={right ? 'Richtig!' : 'Not quite.'} tone={right ? 'good' : 'wrong'} due={due} />
      )}
      {due && <div className="actions"><ContinueButton onContinue={onContinue} /></div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Type it

const UMLAUTS = ['ä', 'ö', 'ü', 'ß']
const DONT_KNOW = "(don't know)"

function TypeCard({ word, voiceURI, rate, onContinue }: CardProps) {
  const [typed, setTyped] = useState('')
  const [grade, setGrade] = useState<TypedGrade | null>(null)
  const [gaveUp, setGaveUp] = useState(false)
  const [due, setDue] = useState<Date | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const answer = fullAnswer(word.article, word.german)

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (grade || !typed.trim()) return
    const g = gradeTyped(word.article, word.german, typed)
    setGrade(g)
    speak(answer, voiceURI)
    setDue(await rate(ratingForTyped(g.result), typed))
  }
  const dontKnow = async () => {
    if (grade) return
    setGaveUp(true)
    setGrade({ result: 'wrong', issues: [], expected: answer })
    speak(answer, voiceURI)
    setDue(await rate(Rating.Again, DONT_KNOW))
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
    if (k === 'Enter' && due) { onContinue(); return true }
  })

  const isNoun = wordType(word) === 'noun' && !!word.article
  const verdict = gaveUp ? 'Here it is:' : grade ? { correct: 'Richtig!', almost: 'Almost!', wrong: 'Not quite.' }[grade.result] : ''
  const tone = gaveUp || grade?.result === 'wrong' ? 'wrong' : grade?.result === 'almost' ? 'almost' : 'good'

  return (
    <div className="card big">
      <CardTop label="Type it in German" word={word} hideGender={!grade} />
      <div className="prompt">
        <div className="meaning">{word.meaning}</div>
      </div>
      <form onSubmit={submit}>
        <input
          ref={input}
          className="answer-input"
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); void dontKnow() }
          }}
          disabled={!!grade}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          lang="de"
          placeholder={isNoun ? 'Type der / die / das + the word' : 'Type the German word'}
          aria-label="Your answer"
        />
        {!grade && (
          <div className="input-bar">
            <div className="umlauts">
              {UMLAUTS.map((u) => <button type="button" key={u} onClick={() => insert(u)}>{u}</button>)}
            </div>
            <div className="row">
              <button type="button" onClick={dontKnow}>I don't know</button>
              <button className="primary" type="submit" disabled={!typed.trim()}>Check</button>
            </div>
          </div>
        )}
      </form>
      {grade && (
        <Answer word={word} voiceURI={voiceURI} verdict={verdict} tone={tone} due={due} hideExample>
          {!gaveUp && grade.result !== 'correct' && (
            <>
              <div className="small">You typed: <b>{typed}</b></div>
              {grade.issues.length > 0 && <ul className="small">{grade.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
            </>
          )}
        </Answer>
      )}
      {due && <div className="actions"><ContinueButton onContinue={onContinue} /></div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Say it

type SpeakPhase =
  | { k: 'ready' }
  | { k: 'listening' }
  | { k: 'miss'; heard: string[] }
  | { k: 'revealed' } // self-grading fallback
  | { k: 'rated'; ok: boolean; heard?: string[]; gaveUp?: boolean }

function SpeakCard({ word, voiceURI, rate, onContinue }: CardProps) {
  const [canListen, setCanListen] = useState(canUseMic())
  const [phase, setPhase] = useState<SpeakPhase>({ k: 'ready' })
  const [error, setError] = useState('')
  const [due, setDue] = useState<Date | null>(null)
  const stopRef = useRef<() => void>(() => {})
  useEffect(() => () => stopRef.current(), [])

  const answer = fullAnswer(word.article, word.german)

  const finish = async (rating: Grade, said: string, ok: boolean, heard?: string[], gaveUp?: boolean) => {
    setPhase({ k: 'rated', ok, heard, gaveUp })
    setDue(await rate(rating, said))
  }

  const listen = async () => {
    setError('')
    setPhase({ k: 'listening' })
    const l = listenOnce()
    stopRef.current = l.stop
    try {
      const heard = await l.result
      speak(answer, voiceURI)
      if (speechMatches(word.german, heard)) await finish(Rating.Good, heard[0] ?? '', true, heard)
      else setPhase({ k: 'miss', heard })
    } catch (e) {
      const msg = (e as Error).message
      markMicFailed(msg)
      setCanListen(canUseMic())
      setError(msg)
      setPhase({ k: 'ready' })
    }
  }

  const reveal = () => {
    speak(answer, voiceURI)
    setPhase({ k: 'revealed' })
  }
  const dontKnow = () => {
    speak(answer, voiceURI)
    void finish(Rating.Again, DONT_KNOW, false, undefined, true)
  }

  useKeys((k) => {
    if (phase.k === 'ready') {
      if (k === 'Enter') { void (canListen ? listen() : reveal()); return true }
      if (k === '0') { dontKnow(); return true }
    }
    if (phase.k === 'miss') {
      if (k === 'r' || k === 'R' || k === 'Enter') { void listen(); return true }
      if (k === '1') { void finish(Rating.Hard, phase.heard[0] ?? '', true, phase.heard); return true }
      if (k === '2') { void finish(Rating.Again, phase.heard[0] ?? '', false, phase.heard); return true }
    }
    if (phase.k === 'revealed') {
      if (k === '1') { void finish(Rating.Good, '(self-graded)', true); return true }
      if (k === '2') { void finish(Rating.Hard, '(self-graded)', true); return true }
      if (k === '3') { void finish(Rating.Again, '(self-graded)', false); return true }
    }
    if (phase.k === 'rated' && due && k === 'Enter') { onContinue(); return true }
  })

  const answered = phase.k === 'miss' || phase.k === 'revealed' || phase.k === 'rated'

  return (
    <div className="card big">
      <CardTop label="Say it in German" word={word} hideGender={!answered} />
      <div className="prompt">
        <div className="meaning">{word.meaning}</div>
      </div>
      {error && <p className="notice bad small">{error}{!canListen && ' Switched to say-it-yourself mode.'}</p>}

      {phase.k === 'ready' && (
        <div className="actions">
          {canListen ? (
            <button className="primary big mic" onClick={listen}>🎤 Speak</button>
          ) : (
            <>
              <span className="muted">Say it out loud, then check yourself.</span>
              <button className="primary big" onClick={reveal}>Reveal</button>
            </>
          )}
          <button onClick={dontKnow}>I don't know</button>
        </div>
      )}
      {phase.k === 'listening' && (
        <div className="actions">
          <span className="listening big-text">🎤 Listening… say {word.article ? <i>der / die / das + word</i> : 'the word'}</span>
          <button onClick={() => stopRef.current()}>Stop</button>
        </div>
      )}
      {phase.k === 'miss' && (
        <>
          <Answer word={word} voiceURI={voiceURI} verdict={`I heard ${heardText(phase.heard)}`} tone="almost" due={null} hideExample />
          <div className="actions">
            <button className="primary big" onClick={listen}>Try again</button>
            <button onClick={() => finish(Rating.Hard, phase.heard[0] ?? '', true, phase.heard)}>I said it right</button>
            <button className="danger" onClick={() => finish(Rating.Again, phase.heard[0] ?? '', false, phase.heard)}>I got it wrong</button>
          </div>
        </>
      )}
      {phase.k === 'revealed' && (
        <>
          <Answer word={word} voiceURI={voiceURI} verdict="Did you say it right?" tone="almost" due={null} hideExample />
          <div className="actions">
            <button className="primary big" onClick={() => finish(Rating.Good, '(self-graded)', true)}>Yes</button>
            <button onClick={() => finish(Rating.Hard, '(self-graded)', true)}>Mostly</button>
            <button className="danger" onClick={() => finish(Rating.Again, '(self-graded)', false)}>No</button>
          </div>
        </>
      )}
      {phase.k === 'rated' && (
        <>
          <Answer
            word={word}
            voiceURI={voiceURI}
            verdict={phase.gaveUp ? 'Here it is:' : phase.ok ? 'Gut gesagt!' : 'Keep practising.'}
            tone={phase.ok ? 'good' : 'wrong'}
            due={due}
            hideExample
          >
            {phase.heard && <div className="small">I heard {heardText(phase.heard)}</div>}
          </Answer>
          {due && <div className="actions"><ContinueButton onContinue={onContinue} /></div>}
        </>
      )}
    </div>
  )
}
