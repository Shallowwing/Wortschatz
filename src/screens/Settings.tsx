import { useEffect, useState } from 'react'
import { clearAll, exportBackup, importBackup } from '../db'
import { downloadText, today } from '../lib/download'
import { hasSpeechRecognition, hasSpeechSynthesis, listenOnce, speak, whenVoicesReady } from '../lib/speech'
import type { Settings } from '../lib/types'

interface Props {
  settings: Settings
  onChange(patch: Partial<Settings>): Promise<void>
  onDataReplaced(): Promise<void>
}

export default function SettingsScreen({ settings, onChange, onDataReplaced }: Props) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [perDay, setPerDay] = useState(String(settings.newPerDay))
  const [mic, setMic] = useState<{ state: 'idle' | 'listening' | 'done' | 'error'; text: string }>({ state: 'idle', text: '' })
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    void whenVoicesReady().then(setVoices)
  }, [])

  const savePerDay = () => {
    const n = Math.max(0, Math.min(100, Math.round(Number(perDay))))
    if (Number.isFinite(n)) void onChange({ newPerDay: n })
    setPerDay(String(Number.isFinite(n) ? n : settings.newPerDay))
  }

  const testMic = async () => {
    setMic({ state: 'listening', text: '' })
    try {
      const heard = await listenOnce().result
      setMic({ state: 'done', text: heard.length ? `Heard: “${heard[0]}”` : 'Heard nothing. Try again a little louder.' })
    } catch (e) {
      setMic({ state: 'error', text: (e as Error).message })
    }
  }

  const doExport = async () => {
    const data = await exportBackup()
    downloadText(`wortschatz-backup-${today()}.json`, JSON.stringify(data), 'application/json')
    setBackupMsg({ ok: true, text: `Saved a backup with ${data.words.length} words and ${data.logs.length} reviews.` })
  }

  const doImport = async (file: File | undefined) => {
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      if (!confirm('Replace ALL current lists and progress with this backup?')) return
      await importBackup(data)
      await onDataReplaced()
      setBackupMsg({ ok: true, text: `Restored ${data.words.length} words and ${data.logs.length} reviews.` })
    } catch (e) {
      setBackupMsg({ ok: false, text: e instanceof SyntaxError ? 'That file is not valid JSON.' : (e as Error).message })
    }
  }

  const doReset = async () => {
    if (!confirm('Delete ALL lists, words and progress from this browser? Export a backup first if you want to keep them.')) return
    await clearAll()
    await onDataReplaced()
    setBackupMsg({ ok: true, text: 'All data deleted.' })
  }

  return (
    <>
      <div className="card stack">
        <h2>Settings</h2>
        <label>
          <span>New words per day</span>
          <input type="number" min={0} max={100} value={perDay} onChange={(e) => setPerDay(e.target.value)} onBlur={savePerDay}
            onKeyDown={(e) => e.key === 'Enter' && savePerDay()} />
        </label>
        <p className="small muted">Each new word adds 3 cards (recognise, type, say), so 10 new words is about 30 cards on the first day, plus reviews.</p>
      </div>

      <div className="card stack">
        <h3>German voice</h3>
        {!hasSpeechSynthesis() ? (
          <p className="muted">This browser can't speak text aloud.</p>
        ) : voices.length === 0 ? (
          <p className="muted">No German voice found. On a Mac, add one in System Settings → Accessibility → Spoken Content → System voice → Manage Voices → German.</p>
        ) : (
          <div className="row">
            <select value={settings.voiceURI ?? ''} onChange={(e) => onChange({ voiceURI: e.target.value || undefined })} aria-label="German voice">
              <option value="">Automatic</option>
              {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
            </select>
            <button onClick={() => speak('Guten Tag! Das ist der Tisch.', settings.voiceURI)}>▶ Test voice</button>
          </div>
        )}
      </div>

      <div className="card stack">
        <h3>Microphone</h3>
        {hasSpeechRecognition() ? (
          <>
            <p className="small muted">Chrome sends your speech to Google for recognition and needs an internet connection. Allow the microphone when the browser asks.</p>
            <div className="row">
              <button onClick={testMic} disabled={mic.state === 'listening'}>{mic.state === 'listening' ? '🎤 Listening… say something in German' : '🎤 Test microphone'}</button>
            </div>
            {mic.text && <p className={`notice ${mic.state === 'error' ? 'bad' : ''}`}>{mic.text}</p>}
          </>
        ) : (
          <p className="muted">Speech recognition isn't available in this browser (use Chrome). Speaking cards will let you check yourself instead.</p>
        )}
      </div>

      <div className="card stack">
        <h3>Backup</h3>
        <p className="small muted">Your words and progress live only in this browser. Export a backup now and then, and import it to restore or move to another computer.</p>
        <div className="row">
          <button className="primary" onClick={doExport}>Export backup</button>
          <label className="button" style={{ display: 'inline-block' }}>
            Import backup…
            <input type="file" accept=".json,application/json" style={{ display: 'none' }}
              onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <button className="danger" onClick={doReset} style={{ marginLeft: 'auto' }}>Delete all data</button>
        </div>
        {backupMsg && <p className={`notice ${backupMsg.ok ? '' : 'bad'}`}>{backupMsg.text}</p>}
      </div>
    </>
  )
}
