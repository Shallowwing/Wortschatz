import { useCallback, useEffect, useState } from 'react'
import { db, getSettings, saveSettings } from './db'
import type { Settings, WordList } from './lib/types'
import { DEFAULT_SETTINGS } from './lib/types'
import Today from './screens/Today'
import Session from './screens/Session'
import Lists from './screens/Lists'
import SettingsScreen from './screens/Settings'
import MyWords from './screens/MyWords'

export type View = 'today' | 'session' | 'words' | 'lists' | 'settings'

const NAV_LABEL = { today: 'Today', words: 'My words', lists: 'Lists', settings: 'Settings' }

export default function App() {
  const [view, setView] = useState<View>('today')
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [lists, setLists] = useState<WordList[] | null>(null)

  const reload = useCallback(async () => {
    const [s, l] = await Promise.all([getSettings(), db.lists.orderBy('id').toArray()])
    // Keep a valid active list: fall back to the first one.
    if ((s.activeListId === undefined || !l.some((x) => x.id === s.activeListId)) && l.length) {
      s.activeListId = l[0].id
      await saveSettings({ activeListId: s.activeListId })
    }
    setSettings(s)
    setLists(l)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const updateSettings = async (patch: Partial<Settings>) => setSettings(await saveSettings(patch))

  if (!lists) return null
  const activeList = lists.find((l) => l.id === settings.activeListId)

  return (
    <>
      <header className="topbar">
        <div className="brand">Wortschatz</div>
        {view !== 'session' && (
          <nav className="nav">
            {(['today', 'words', 'lists', 'settings'] as const).map((v) => (
              <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => setView(v)}>
                {NAV_LABEL[v]}
              </button>
            ))}
          </nav>
        )}
      </header>
      <main>
        {view === 'today' && (
          <Today
            lists={lists}
            activeList={activeList}
            settings={settings}
            onPickList={(id) => updateSettings({ activeListId: id })}
            onStart={() => setView('session')}
            onGoToLists={() => setView('lists')}
          />
        )}
        {view === 'session' && activeList && (
          <Session list={activeList} settings={settings} onExit={() => setView('today')} />
        )}
        {view === 'words' && <MyWords lists={lists} />}
        {view === 'lists' && (
          <Lists
            lists={lists}
            activeListId={settings.activeListId}
            onChanged={reload}
            onStudy={async (id) => {
              await updateSettings({ activeListId: id })
              setView('today')
            }}
          />
        )}
        {view === 'settings' && <SettingsScreen settings={settings} onChange={updateSettings} onDataReplaced={reload} />}
      </main>
    </>
  )
}
