import type { ReactNode } from 'react'
import type { StateDTO, TopicDTO } from '../shared/api'

/** Titel: Thementitel (Spalte F) oder z. B. "Einleitung – Funk Ben-Luca" */
export function topicTitle(t: TopicDTO, s: StateDTO) {
  const own = t.cells[s.titleCol]
  if (own) return own
  const fb = s.fallbackCols.map((c) => t.cells[c]).filter(Boolean)
  return fb.join(' – ') || t.cells.find(Boolean) || `Zeile ${t.row}`
}

/** Unterzeile der Karte */
export function topicSub(t: TopicDTO, s: StateDTO) {
  const used = new Set([s.titleCol, ...s.groupCols, ...(t.cells[s.titleCol] ? [] : s.fallbackCols)])
  const parts = t.cells.filter((v, i) => v && !used.has(i))
  // doppelte Angaben weglassen ("04 Einleitung · Einleitung")
  return parts.filter((v, i) => !parts.some((o, j) => j !== i && o.length > v.length && o.toLowerCase().includes(v.toLowerCase()))).join(' · ')
}

export const groupLabel = (t: TopicDTO, s: StateDTO) =>
  s.groupCols
    .map((c) => t.cells[c])
    .filter(Boolean)
    .join(' · ')

/** alle Infos mit Überschrift (A–F und ab I) */
export function topicDetails(t: TopicDTO, s: StateDTO) {
  const a = t.cells.map((value, i) => ({ label: s.columns[i]?.label || String.fromCharCode(65 + i), value, id: 'c' + i }))
  const b = t.extra.map((value, i) => ({ label: s.extraHeaders[i] || String.fromCharCode(73 + i), value, id: 'x' + i }))
  return [...a, ...b].filter((x) => x.value)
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
  const refCount = t.refs ? t.refs.split(';').filter((x) => x.trim()).length : 0
  const sub = topicSub(t, s)
  return (
    <div className={`topic ${props.expanded ? 'expanded' : ''} ${props.status ?? ''}`}>
      <button className="topic-head" onClick={props.onToggle} aria-expanded={props.expanded}>
        <div className="topic-main">
          <div className="topic-title">{topicTitle(t, s)}</div>
          {sub && <div className="topic-meta">{sub}</div>}
        </div>
        <div className="topic-side">
          {props.showName && t.name && <span className="who">{t.name.split(' ')[0]}</span>}
          {props.status === 'done' && <span className="badge done">✓ {refCount}</span>}
          {props.status === 'todo' && t.draft?.length ? <span className="badge">{t.draft.length} Entwurf</span> : null}
          {t.pending && (
            <span className="badge warn" title="Wird in die Tabelle nachgetragen">
              ⏳
            </span>
          )}
        </div>
      </button>
      {props.expanded && (
        <div className="topic-body">
          <dl>
            {topicDetails(t, s).map((m) => (
              <div key={m.id}>
                <dt>{m.label}</dt>
                <dd>{m.value}</dd>
              </div>
            ))}
            {t.name && (
              <div>
                <dt>{s.nameHeader}</dt>
                <dd>{t.name}</dd>
              </div>
            )}
            {t.refs && (
              <div>
                <dt>{s.refsHeader}</dt>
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

/** Liste mit Zwischenüberschriften (Datum · Jugendstundenart) */
export function Grouped(props: { topics: TopicDTO[]; state: StateDTO; render: (t: TopicDTO) => ReactNode }) {
  const out: ReactNode[] = []
  let last: string | null = null
  for (const t of props.topics) {
    const g = groupLabel(t, props.state)
    if (g && g !== last) out.push(<div className="group" key={'g' + t.key}>{g}</div>)
    last = g
    out.push(props.render(t))
  }
  return <>{out}</>
}
