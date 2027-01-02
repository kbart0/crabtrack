import { useState, type ReactNode } from 'react'

export function formatDetailDate(v?: string | null): string {
  if (!v) return '-'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v)
  return m ? `${m[2]}/${m[3]}/${m[1]}` : v
}

export function formatDetailDateTime(iso?: string | null): string {
  if (!iso) return '-'
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function textOrDash(v?: string | null, mono = false): ReactNode {
  if (!v || !String(v).trim()) return <span className="muted">-</span>
  return mono ? <span className="mono">{v}</span> : v
}

export function dateOrDash(v?: string | null): ReactNode {
  return v ? formatDetailDate(v) : <span className="muted">-</span>
}

export function DetailSection({
  title,
  headerRight,
  children,
  defaultOpen = true,
  plain = false,
  className = '',
}: {
  title: string
  headerRight?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  plain?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className={`detail-card ${className}`.trim()}>
      <div className="detail-card-header">
        <button
          type="button"
          className="detail-card-toggle"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
        >
          <span className="detail-card-title">{title}</span>
          <span className="detail-card-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
        </button>
        {headerRight && <div className="detail-card-header-right">{headerRight}</div>}
      </div>
      {open && (
        <div className={`detail-card-body ${plain ? 'detail-card-body-plain' : ''}`.trim()}>{children}</div>
      )}
    </section>
  )
}

export function DetailRow({ label, top = false, children }: { label: string; top?: boolean; children: ReactNode }) {
  return (
    <div className={`detail-row ${top ? 'detail-row-top' : ''}`.trim()}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export function EditRow({ label, top = false, children }: { label: string; top?: boolean; children: ReactNode }) {
  return (
    <div className={`detail-row detail-edit-row ${top ? 'detail-row-top' : ''}`.trim()}>
      <span className="detail-edit-label">{label}</span>
      <div className="detail-edit-control">{children}</div>
    </div>
  )
}
