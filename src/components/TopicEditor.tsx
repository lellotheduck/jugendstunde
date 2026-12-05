import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import type { StateDTO, TopicDTO } from '../shared/api'
import { BOOKS, joinRefs, parseRefs, splitRefs, suggestBooks } from '../shared/bible'
import { topicDetails, topicTitle, groupLabel } from './TopicCard'

export function TopicEditor(props: {
  topic: TopicDTO
  state: StateDTO
  me: string
  onBack: () => void
  onSaved: (t: TopicDTO | undefined, msg: string, kind: 'ok' | 'warn') => void
  onReleased: (t: TopicDTO | undefined) => void
  onError: (e: unknown) => void
  savedText: (saved: 'sheet' | 'pending', ok: string) => string
  onEditInfo: () => void
}) {
  const { topic: t, state: s, me } = props
  const done = !!t.refs
  const initial = useMemo(() => t.draft ?? (t.refs ? splitRefs(t.refs) : []), [t.key]) // eslint-disable-line react-hooks/exhaustive-deps
  const [refs, setRefs] = useState<string[]>(initial)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [draftState, setDraftState] = useState<'' | 'saving' | 'saved' | 'error'>('')
  const [confirm, setConfirm] = useState<'finish' | 'release' | null>(null)
  const [showBooks, setShowBooks] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const mine = t.name.trim().toLowerCase() === me.trim().toLowerCase()
  const changed = joinRefs(refs) !== joinRefs(initial)

  // Entwurf automatisch speichern (nur solange nicht abgeschlossen)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (done || !mine) return
    setDraftState('saving')
    const timer = setTimeout(() => {
      api
        .draft(t.key, me, refs)
        .then(() => setDraftState('saved'))
        .catch(() => setDraftState('error'))
    }, 700)
    return () => clearTimeout(timer)
  }, [refs]) // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = useMemo(() => (input.trim() ? parseRefs(input) : null), [input])
  const lettersOnly = /^\s*([1-3]\.?\s*)?[a-zäöüß]+\.?\s*$/i.test(input)
  const suggestions = lettersOnly ? suggestBooks(input) : []

  const add = () => {
    if (!parsed) return
    if (parsed.errors.length || !parsed.refs.length) {
      inputRef.current?.focus()
      return
    }
    setRefs((r) => [...r, ...parsed.refs.map((x) => x.text).filter((x) => !r.includes(x))])
    setInput('')
    inputRef.current?.focus()
  }

  const move = (i: number, d: number) =>
    setRefs((r) => {
      const n = [...r]
      const j = i + d
      if (j < 0 || j >= n.length) return r
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })

  const finish = async () => {
    setBusy(true)
    try {
      const r = await api.finish(t.key, me, refs)
      props.onSaved(r.topic, props.savedText(r.saved, done ? 'Änderungen in der Tabelle gespeichert' : 'Fertig! Bibelstellen in die Tabelle eingetragen'), r.saved === 'sheet' ? 'ok' : 'warn')
      setConfirm(null)
      props.onBack()
    } catch (e) {
      props.onError(e)
    } finally {
      setBusy(false)
    }
  }

  const release = async () => {
    setBusy(true)
    try {
      const r = await api.release(t.key, me)
      props.onReleased(r.topic)
    } catch (e) {
      props.onError(e)
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  return (
    <div className="app editor">
      <header className="top">
        <button className="icon" onClick={props.onBack} aria-label="Zurück">
          ‹
        </button>
        <div className="brand">
          <div>
            <h1 className="clamp">{topicTitle(t, s)}</h1>
            <small>
              {groupLabel(t, s) ? groupLabel(t, s) + ' · ' : ''}
              {done ? '✓ fertig' : 'in Arbeit'}
              {t.pending ? ' · ⏳ wird nachgetragen' : ''}
            </small>
          </div>
        </div>
      </header>

      <main className="list">
        <dl className="details">
          {topicDetails(t, s).map((m) => (
            <div key={m.id}>
              <dt>{m.label}</dt>
              <dd>{m.value}</dd>
            </div>
          ))}
        </dl>

        <button className="link small edit-info" onClick={props.onEditInfo}>
          ✏️ Angaben bearbeiten (Datum, Name …)
        </button>

        <h2>{s.refsHeader.replace(/\s*\(.*\)\s*$/, '') || 'Bibelstellen'}</h2>
        {mine ? (
          <>
            <p className="hint">
              Trag jede Bibelstelle ein, die genannt wird – Abkürzungen gehen auch (z. B. <code>joh 3,16</code>,{' '}
              <code>1kor 13 4-7</code>, <code>Ps 23</code>). Sie wird automatisch ausgeschrieben.
            </p>
            <form
              className="ref-input"
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
            >
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="z. B. Joh 3,16"
                autoCapitalize="words"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-label="Bibelstelle"
              />
              <button className="primary" type="submit" disabled={!parsed || !!parsed.errors.length || !parsed.refs.length}>
                +
              </button>
            </form>
            <div className="preview">
              {suggestions.length > 0 && (
                <div className="suggest">
                  {suggestions.map((b) => (
                    <button
                      key={b.name}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setInput(b.name + ' ')
                        inputRef.current?.focus()
                      }}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
              {parsed && !lettersOnly && parsed.refs.length > 0 && !parsed.errors.length && (
                <div className="ok">→ {parsed.refs.map((r) => r.text).join('; ')}</div>
              )}
              {parsed && !lettersOnly && parsed.errors.map((e) => <div className="err" key={e}>{e}</div>)}
              {!input && (
                <button type="button" className="link small" onClick={() => setShowBooks((v) => !v)}>
                  {showBooks ? 'Bücherliste ausblenden' : 'Buch aus Liste wählen'}
                </button>
              )}
              {showBooks && !input && (
                <div className="books">
                  {BOOKS.map((b) => (
                    <button
                      key={b.name}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setInput(b.name + ' ')
                        setShowBooks(false)
                        inputRef.current?.focus()
                      }}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <ol className="refs">
              {refs.map((r, i) => (
                <li key={r}>
                  <span>{r}</span>
                  <button className="icon small" onClick={() => move(i, -1)} disabled={i === 0} aria-label="nach oben">
                    ↑
                  </button>
                  <button className="icon small danger" onClick={() => setRefs(refs.filter((x) => x !== r))} aria-label="entfernen">
                    ✕
                  </button>
                </li>
              ))}
            </ol>
            {!refs.length && <p className="empty small">Noch keine Bibelstellen.</p>}
            {!done && refs.length > 0 && (
              <p className="muted small">
                {draftState === 'saving' ? 'Entwurf wird gespeichert …' : draftState === 'saved' ? '✓ Entwurf gespeichert (auch auf anderen Geräten)' : draftState === 'error' ? '⚠︎ Entwurf nicht gespeichert – bist du online?' : 'Entwurf'}
              </p>
            )}

            <div className="actions">
              {(!done || changed) && (
                <button className="primary wide" disabled={!refs.length || busy} onClick={() => setConfirm('finish')}>
                  {done ? 'Änderungen speichern' : '✓ Abschließen & in Tabelle eintragen'}
                </button>
              )}
              {!done && (
                <button className="wide subtle" disabled={busy} onClick={() => setConfirm('release')}>
                  Thema zurückgeben
                </button>
              )}
            </div>
          </>
        ) : (
          <p>{t.refs || <span className="muted">Noch keine Bibelstellen.</span>}</p>
        )}
      </main>

      {confirm && (
        <div className="modal" onClick={() => !busy && setConfirm(null)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            {confirm === 'finish' ? (
              <>
                <h2>{done ? 'Änderungen speichern?' : 'Abschließen?'}</h2>
                <p className="muted">Das wird in Spalte H der Tabelle eingetragen:</p>
                <p className="excel-preview">{joinRefs(refs)}</p>
                <div className="row">
                  <button disabled={busy} onClick={() => setConfirm(null)}>
                    Abbrechen
                  </button>
                  <button className="primary" disabled={busy} onClick={finish}>
                    {busy ? 'Speichere …' : 'Eintragen'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2>Thema zurückgeben?</h2>
                <p className="muted">Dein Name wird aus der Tabelle entfernt und das Thema ist wieder offen.</p>
                <div className="row">
                  <button disabled={busy} onClick={() => setConfirm(null)}>
                    Abbrechen
                  </button>
                  <button className="danger" disabled={busy} onClick={release}>
                    {busy ? '…' : 'Zurückgeben'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
