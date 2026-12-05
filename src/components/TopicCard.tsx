import type { ReactNode } from 'react'
import type { StateDTO, TopicDTO } from '../shared/api'

export const topicTitle = (t: TopicDTO, s: StateDTO) => t.cells[s.titleCol] || t.cells.find(Boolean) || `Zeile ${t.row}`

/** Zusatzinfos (alle Spalten A–F außer dem Titel) */
export function topicMeta(t: TopicDTO, s: StateDTO) {
  return t.cells.map((v, i) => ({ label: s.headers[i] || String.fromCharCode(65 + i), value: v, i })).filter((x) => x.value && x.i !== s.titleCol)
}

export function TopicCard(props: {
  topic: TopicDTO
  state: StateDTO
  expanded?: boolean
  onToggle: () => void
  status?: 'todo' | 'done'
  showName?: boolean
  children?: ReactNode
}) {
  const { topic: t, state: s } = props
  const meta = topicMeta(t, s)
  const refCount = t.refs ? t.refs.split(';').filter((x) => x.trim()).length : 0
  return (
    <div className={`topic ${props.expanded ? 'expanded' : ''} ${props.status ?? ''}`}>
      <button className="topic-head" onClick={props.onToggle} aria-expanded={props.expanded}>
        <div className="topic-main">
          <div className="topic-title">{topicTitle(t, s)}</div>
          <div className="topic-meta">{meta.map((m) => m.value).join(' · ')}</div>
        </div>
        <div className="topic-side">
          {props.showName && t.name && <span className="who">{t.name.split(' ')[0]}</span>}
          {props.status === 'done' && <span className="badge done">✓ {refCount}</span>}
          {props.status === 'todo' && t.draft?.length ? <span className="badge">{t.draft.length} Entwurf</span> : null}
          {t.pending && (
            <span className="badge warn" title="Wird in die Excel-Datei nachgetragen">
              ⏳
            </span>
          )}
        </div>
      </button>
      {props.expanded && (
        <div className="topic-body">
          <dl>
            {meta.map((m) => (
              <div key={m.i}>
                <dt>{m.label}</dt>
                <dd>{m.value}</dd>
              </div>
            ))}
            {t.name && (
              <div>
                <dt>{s.headers[6] || 'Name'}</dt>
                <dd>{t.name}</dd>
              </div>
            )}
            {t.refs && (
              <div>
                <dt>{s.headers[7] || 'Bibelstellen'}</dt>
                <dd>{t.refs}</dd>
              </div>
            )}
          </dl>
          {props.children}
        </div>
      )}
    </div>
  )
}
