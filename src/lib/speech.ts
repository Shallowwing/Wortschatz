/** Browser text-to-speech and speech recognition, German only. */

export function hasSpeechSynthesis(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function germanVoices(): SpeechSynthesisVoice[] {
  if (!hasSpeechSynthesis()) return []
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('de'))
}

/** Voices load asynchronously in Chrome; resolve once they are available. */
export function whenVoicesReady(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (!hasSpeechSynthesis()) return resolve([])
    const now = germanVoices()
    if (now.length) return resolve(now)
    const done = () => resolve(germanVoices())
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

export function speak(text: string, voiceURI?: string, rate = 0.9) {
  if (!hasSpeechSynthesis() || !text) return
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'de-DE'
  u.rate = rate
  const voices = germanVoices()
  const voice = voices.find((v) => v.voiceURI === voiceURI) ?? voices.find((v) => v.lang === 'de-DE') ?? voices[0]
  if (voice) u.voice = voice
  synth.speak(u)
}

// --- recognition ---

interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}
interface RecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: RecognitionResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  abort(): void
}
type RecognitionCtor = new () => RecognitionLike

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function hasSpeechRecognition(): boolean {
  return recognitionCtor() !== undefined
}

export interface Listening {
  /** Resolves with everything the recogniser thought it heard (best guess first). */
  result: Promise<string[]>
  stop(): void
}

const ERROR_TEXT: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in the browser’s address bar, then try again.',
  'no-speech': 'I didn’t hear anything. Try again a little louder.',
  'audio-capture': 'No microphone found.',
  network: 'Speech recognition needs an internet connection in Chrome.',
}

export function listenOnce(): Listening {
  const Ctor = recognitionCtor()
  if (!Ctor) {
    return { result: Promise.reject(new Error('Speech recognition is not supported in this browser.')), stop() {} }
  }
  const rec = new Ctor()
  rec.lang = 'de-DE'
  rec.interimResults = false
  rec.maxAlternatives = 5
  const result = new Promise<string[]>((resolve, reject) => {
    let heard: string[] = []
    rec.onresult = (e) => {
      const first = e.results[0]
      heard = Array.from({ length: first.length }, (_, i) => first[i].transcript)
    }
    rec.onerror = (e) => reject(new Error(ERROR_TEXT[e.error] ?? `Speech recognition error: ${e.error}`))
    rec.onend = () => resolve(heard)
  })
  rec.start()
  return { result, stop: () => rec.abort() }
}
