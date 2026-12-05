import { useState } from 'react'
import { api } from '../api'
import type { StateDTO, TopicDTO } from '../shared/api'

const deToIso = (v: string) => {
  const m = v.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}

/** Neues Thema als Zeile unten in der Tabelle anhängen */
export function AddTopic(props: {
  state: StateDTO
  me: string
  onClose: () => void
  onAdded: (t: TopicDTO | undefined, saved: 'sheet' | 'pending') => void
  onError: (e: unknown) => void
}) {
  const { state: s } = props
  const initial = () => s.columns.map((c) => (c.kind === 'date' ? deToIso(c.last) : ''))
  const [values, setValues] = useState<string[]>(initial)
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(0)

  const set = (i: number, v: string) => setValues((x) => x.map((old, j) => (j === i ? v : old)))

  const save = async (again: boolean) => {
    setBusy(true)
    try {
      const r = await api.add(props.me, values)
      props.onAdded(r.topic, r.saved)
      setCount((c) => c + 1)
      if (again) {
        // Datum und Gruppenfelder (z. B. Jugendstundenart) stehen lassen, Rest leeren
        setValues((x) => x.map((v, i) => (s.columns[i].kind === 'date' || s.groupCols.includes(i) ? v : '')))
      } else props.onClose()
    } catch (e) {
      props.onError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal" onClick={() => !busy && props.onClose()}>
      <form
        className="card add"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        <h2>Thema hinzufügen</h2>
        <p className="muted small">Wird unten in der Tabelle als neue Zeile eingetragen.{count ? ` (${count} hinzugefügt)` : ''}</p>
        {s.columns.map((c, i) => (
          <label key={i}>
            <span>{c.label}</span>
            {c.kind === 'date' ? (
              <input type="date" value={values[i]} onChange={(e) => set(i, e.target.value)} />
            ) : (
              <>
                <input
                  value={values[i]}
                  onChange={(e) => set(i, e.target.value)}
                  list={c.options.length ? `opt-${i}` : undefined}
                  inputMode={c.kind === 'number' ? 'decimal' : undefined}
                  placeholder={c.last ? `z. B. ${c.last}` : ''}
                />
                {c.options.length > 0 && (
                  <datalist id={`opt-${i}`}>
                    {c.options.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                )}
              </>
            )}
          </label>
        ))}
        <div className="row">
          <button type="button" disabled={busy} onClick={props.onClose}>
            {count ? 'Fertig' : 'Abbrechen'}
          </button>
          <button type="button" disabled={busy || !values.some(Boolean)} onClick={() => save(true)}>
            + weiteres
          </button>
          <button className="primary" type="submit" disabled={busy || !values.some(Boolean)}>
            {busy ? 'Speichere …' : 'Speichern'}
          </button>
        </div>
      </form>
    </div>
  )
}
