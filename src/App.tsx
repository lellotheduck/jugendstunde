import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError, codeStore } from './api'
import type { StateDTO, TopicDTO } from './shared/api'
import { TopicEditor } from './components/TopicEditor'
import { TopicCard, topicTitle, Grouped } from './components/TopicCard'
import { AddTopic } from './components/AddTopic'

type Tab = 'open' | 'mine' | 'all'

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export interface Toast {
  text: string
  kind?: 'ok' | 'warn' | 'error'
  action?: { label: string; run: () => void }
}

export default function App() {
  const [state, setState] = useState<StateDTO | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(false)
  const [me, setMe] = useState(() => localStorage.getItem('js:name') ?? '')
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('js:name') ? 'mine' : 'open'))
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [editKey, setEditKey] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [choosingName, setChoosingName] = useState(false)
  const [personFilter, setPersonFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const [changing, setChanging] = useState<TopicDTO | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setState(await api.state())
      setError(null)
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, String(e)))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [load])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.action ? 6000 : 3500)
    return () => clearTimeout(t)
  }, [toast])

  const replaceTopic = (t?: TopicDTO) => {
    if (!t) return
    setState((s) => (s ? { ...s, topics: s.topics.map((x) => (x.key === t.key ? t : x)) } : s))
  }

  const fail = (e: unknown) => {
    setToast({ text: e instanceof Error ? e.message : String(e), kind: 'error' })
    if (e instanceof ApiError && (e.status === 409 || e.status === 404)) load()
  }

  const savedText = (saved: 'sheet' | 'pending', ok: string) =>
    saved === 'sheet' ? ok : `${ok} – die Tabelle ist gerade in Benutzung, der Eintrag wird automatisch nachgetragen.`

  const claim = async (t: TopicDTO) => {
    setBusy(t.key)
    try {
      const r = await api.claim(t.key, me)
      replaceTopic(r.topic)
      setOpenKey(null)
      setToast({
        text: savedText(r.saved, `„${topicTitle(t, state!)}“ gehört jetzt zu deinen Themen`),
        kind: r.saved === 'sheet' ? 'ok' : 'warn',
        action: { label: 'Öffnen', run: () => setEditKey(t.key) },
      })
    } catch (e) {
      fail(e)
    } finally {
      setBusy(null)
    }
  }

  const topics = state?.topics ?? []
  const q = query.trim().toLowerCase()
  const match = (t: TopicDTO) => !q || [...t.cells, ...t.extra, t.name, t.refs].some((c) => c.toLowerCase().includes(q))
  const open = useMemo(() => topics.filter((t) => !t.name && !t.refs), [topics])
  const mine = useMemo(() => topics.filter((t) => me && sameName(t.name, me)), [topics, me])
  const mineOpen = mine.filter((t) => !t.refs)
  const mineDone = mine.filter((t) => t.refs)
  const doneCount = topics.filter((t) => t.refs).length

  // ---------- Bildschirme ----------

  if (error?.status === 401)
    return (
      <CodePrompt
        onSubmit={(c) => {
          codeStore.set(c)
          load()
        }}
        wrong={!!codeStore.get()}
      />
    )

  if (!me || choosingName)
    return (
      <NamePicker
        names={state?.names ?? []}
        current={me}
        loading={!state && !error}
        onPick={(n) => {
          localStorage.setItem('js:name', n)
          setMe(n)
          setChoosingName(false)
          setTab('open')
        }}
        onCancel={me ? () => setChoosingName(false) : undefined}
      />
    )

  const editing = editKey ? topics.find((t) => t.key === editKey) : undefined
  const toastEl = (
    <>
      {toast && (
        <div className={`toast ${toast.kind ?? ''}`} role="status">
          <span>{toast.text}</span>
          {toast.action && (
            <button
              onClick={() => {
                toast.action!.run()
                setToast(null)
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </>
  )

  const changeForm = (
    <>
      {changing && state && (
        <AddTopic
          state={state}
          me={me}
          topic={changing}
          onClose={() => setChanging(null)}
          onAdded={(t, saved, oldKey) => {
            if (t && oldKey) {
              setState((s) => (s ? { ...s, topics: s.topics.map((x) => (x.key === oldKey ? t : x)) } : s))
              setEditKey((k) => (k === oldKey ? t.key : k))
              setOpenKey((k) => (k === oldKey ? t.key : k))
            }
            setToast({ text: savedText(saved, 'Änderungen gespeichert'), kind: saved === 'sheet' ? 'ok' : 'warn' })
          }}
          onError={fail}
        />
      )}
    </>
  )

  if (editing && state)
    return (
      <>
      {changeForm}
      {toastEl}
      <TopicEditor
        topic={editing}
        state={state}
        me={me}
        onBack={() => setEditKey(null)}
        onSaved={(t, msg, kind) => {
          replaceTopic(t)
          setToast({ text: msg, kind })
        }}
        onReleased={(t) => {
          replaceTopic(t)
          setEditKey(null)
          setToast({ text: 'Thema zurückgegeben – es steht wieder in der offenen Liste.' })
        }}
        onError={fail}
        savedText={savedText}
        onEditInfo={() => setChanging(editing)}
      />
      </>
    )

  const people = [...new Set(topics.map((t) => t.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'))
  const allList = topics.filter((t) => (!personFilter ? true : personFilter === '-' ? !t.name : sameName(t.name, personFilter)))

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo">✝︎</span>
          <div>
            <h1>Jugendstunde</h1>
            <small>
              {state?.connected ? `${doneCount} von ${topics.length} Themen fertig` : 'Nachhören & Bibelstellen'}
            </small>
          </div>
        </div>
        <button className="chip me" onClick={() => setChoosingName(true)} title="Name wechseln">
          👤 {me.split(' ')[0]}
        </button>
        <button className="icon" onClick={load} title="Neu laden" aria-label="Neu laden" disabled={loading}>
          <span className={loading ? 'spin' : ''}>⟳</span>
        </button>
      </header>

      {state && !state.connected && (
        <div className="notice warn">
          <b>{state.setupMessage}</b>
          <p>
            Die Einrichtung ist noch nicht abgeschlossen – Anleitung im README (Google Tabelle verbinden).
          </p>
        </div>
      )}
      {error && error.status !== 401 && (
        <div className="notice error">
          <b>Liste konnte nicht geladen werden</b>
          <p>{error.message}</p>
          <button onClick={load}>Noch einmal versuchen</button>
        </div>
      )}

      <nav className="tabs">
        <button className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>
          Offen <span className="count">{open.length}</span>
        </button>
        <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>
          Meine <span className="count">{mineOpen.length}</span>
        </button>
        <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
          Alle
        </button>
      </nav>

      <main className="list">
        {!state && !error && <p className="empty">Lade Themen …</p>}

        {state?.connected && tab !== 'mine' && (
          <input className="search" type="search" placeholder="Suchen …" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}

        {state?.connected && tab === 'open' && (
          <>
            <p className="hint">Tippe auf ein Thema, das du nachhören möchtest.</p>
            <Grouped topics={open.filter(match)} state={state} render={(t) => (
              <TopicCard
                key={t.key}
                topic={t}
                state={state}
                expanded={openKey === t.key}
                onToggle={() => setOpenKey(openKey === t.key ? null : t.key)}
              >
                <button className="primary wide" disabled={busy === t.key} onClick={() => claim(t)}>
                  {busy === t.key ? 'Wird eingetragen …' : '🎧 Ich höre das nach'}
                </button>
                <button className="wide subtle edit-btn" onClick={() => setChanging(t)}>
                  ✏️ Angaben bearbeiten
                </button>
              </TopicCard>
            )} />
            {!open.length && <p className="empty">🎉 Alle Themen sind vergeben.</p>}
            <button className="wide subtle add-btn" onClick={() => setAdding(true)}>
              ＋ Thema hinzufügen
            </button>
            {!!open.length && !open.filter(match).length && <p className="empty">Nichts gefunden.</p>}
          </>
        )}

        {state?.connected && tab === 'mine' && (
          <>
            <h2>In Arbeit</h2>
            {mineOpen.map((t) => (
              <TopicCard key={t.key} topic={t} state={state} onToggle={() => setEditKey(t.key)} status="todo" />
            ))}
            {!mineOpen.length && (
              <p className="empty">
                Du hast gerade kein Thema. <button className="link" onClick={() => setTab('open')}>Thema aussuchen</button>
              </p>
            )}
            {!!mineDone.length && <h2>Fertig</h2>}
            {mineDone.map((t) => (
              <TopicCard key={t.key} topic={t} state={state} onToggle={() => setEditKey(t.key)} status="done" />
            ))}
          </>
        )}

        {state?.connected && tab === 'all' && (
          <>
            <div className="filters">
              <button className={!personFilter ? 'chip on' : 'chip'} onClick={() => setPersonFilter('')}>
                Alle
              </button>
              <button className={personFilter === '-' ? 'chip on' : 'chip'} onClick={() => setPersonFilter('-')}>
                Offen
              </button>
              <button className="chip" onClick={() => setAdding(true)}>
                ＋ Thema
              </button>
              {state.backend !== 'google' && (
                <a className="chip" href={`/api/export${codeStore.get() ? `?code=${encodeURIComponent(codeStore.get())}` : ''}`} download>
                  ⬇ Excel herunterladen
                </a>
              )}
              {people.map((p) => (
                <button key={p} className={personFilter === p ? 'chip on' : 'chip'} onClick={() => setPersonFilter(p)}>
                  {p.split(' ')[0]}
                </button>
              ))}
            </div>
            <Grouped topics={allList.filter(match)} state={state} render={(t) => (
              <TopicCard
                key={t.key}
                topic={t}
                state={state}
                expanded={openKey === t.key}
                onToggle={() => (sameName(t.name, me) ? setEditKey(t.key) : setOpenKey(openKey === t.key ? null : t.key))}
                status={t.refs ? 'done' : t.name ? 'todo' : undefined}
                showName
              >
                {!t.name && (
                  <button className="primary wide" disabled={busy === t.key} onClick={() => claim(t)}>
                    🎧 Ich höre das nach
                  </button>
                )}
                <button className="wide subtle edit-btn" onClick={() => setChanging(t)}>
                  ✏️ Angaben bearbeiten
                </button>
              </TopicCard>
            )} />
          </>
        )}
      </main>

      {changeForm}
      {adding && state && (
        <AddTopic
          state={state}
          me={me}
          onClose={() => setAdding(false)}
          onAdded={(t, saved) => {
            if (t) setState((s) => (s ? { ...s, topics: [...s.topics, t] } : s))
            setToast({ text: savedText(saved, 'Thema hinzugefügt'), kind: saved === 'sheet' ? 'ok' : 'warn' })
          }}
          onError={fail}
        />
      )}

      {toastEl}
    </div>
  )
}

function NamePicker(props: { names: string[]; current: string; loading: boolean; onPick: (n: string) => void; onCancel?: () => void }) {
  return (
    <div className="center">
      <div className="card narrow">
        <h1>Wer bist du?</h1>
        <p className="muted">Dein Name wird in der Tabelle eingetragen, wenn du ein Thema nachhörst.</p>
        {props.loading && <p className="muted">Lade …</p>}
        <div className="names">
          {props.names.map((n) => (
            <button key={n} className={n === props.current ? 'primary' : ''} onClick={() => props.onPick(n)}>
              {n}
            </button>
          ))}
        </div>
        {props.onCancel && (
          <button className="link" onClick={props.onCancel}>
            Abbrechen
          </button>
        )}
      </div>
    </div>
  )
}

function CodePrompt(props: { onSubmit: (c: string) => void; wrong: boolean }) {
  const [code, setCode] = useState('')
  return (
    <div className="center">
      <form
        className="card narrow"
        onSubmit={(e) => {
          e.preventDefault()
          props.onSubmit(code.trim())
        }}
      >
        <h1>Zugangscode</h1>
        <p className="muted">{props.wrong ? 'Der Code stimmt nicht. ' : ''}Den Code bekommst du vom Jugendleiter.</p>
        <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" />
        <button className="primary wide" type="submit">
          Weiter
        </button>
      </form>
    </div>
  )
}
