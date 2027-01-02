import { useState } from 'react'
import type { HistoryEntry } from '../types'

function fmtWhen(iso: string) {
  if (!iso) return '-'
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString()
}

function fmtVal(v: any) {
  if (v === null || v === undefined || v === '') return '(empty)'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function HistoryList({ entries, loading }: { entries: HistoryEntry[]; loading?: boolean }) {
  return (
    <>
      {loading && <div className="muted">Loading history...</div>}
      {!loading && entries.length === 0 && <div className="muted">No history yet.</div>}
      {!loading && entries.map((h) => (
        <div className="history-entry" key={h.id}>
          <div className="history-meta">
            <span className="history-action">{h.action}</span>
            <span>{fmtWhen(h.changed_at)}</span>
          </div>
          {h.changes && h.changes.length > 0 ? (
            <ul className="diff-list">
              {h.changes.map((c, idx) => (
                <li key={idx}>
                  <span className="diff-field">{c.field}</span>:{' '}
                  <span className="diff-old mono">{fmtVal(c.old)}</span>
                  <span className="diff-arrow">→</span>
                  <span className="diff-new mono">{fmtVal(c.new)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="muted" style={{ fontSize: 13 }}>No field-level changes recorded.</div>
          )}
        </div>
      ))}
    </>
  )
}

export default function HistoryPanel({ entries, loading, embedded = false }: { entries: HistoryEntry[]; loading?: boolean; embedded?: boolean }) {
  const [open, setOpen] = useState(false)

  if (embedded) {
    return (
      <div className="history-list history-list-embedded">
        <HistoryList entries={entries} loading={loading} />
      </div>
    )
  }

  return (
    <div className="history-block">
      <button type="button" className="history-toggle" onClick={() => setOpen(o => !o)}>
        {open ? '▾' : '▸'} History <span>({entries.length} {entries.length === 1 ? 'entry' : 'entries'})</span>
      </button>
      {open && (
        <div className="history-list">
          <HistoryList entries={entries} loading={loading} />
        </div>
      )}
    </div>
  )
}
