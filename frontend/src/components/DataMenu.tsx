import { useEffect, useRef, useState } from 'react'

type Props = {
  onImport: () => void
  onExport: () => void
}

export default function DataMenu({ onImport, onExport }: Props) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocMouseDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="data-menu" ref={wrapRef}>
      <button
        className="btn btn-secondary"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        Data
        <svg className="caret" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 7.5 10 13l5.5-5.5" />
        </svg>
      </button>
      {open && (
        <div className="data-menu-dropdown" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onImport() }}
          >
            Import CSV
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onExport() }}
          >
            Export CSV
          </button>
        </div>
      )}
    </div>
  )
}
