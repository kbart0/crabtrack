import React, { useEffect } from 'react'

type Props = {
  title: string
  open: boolean
  onClose: () => void
  wide?: boolean
  children: React.ReactNode
  footer?: React.ReactNode
  headerActions?: React.ReactNode
}

export default function Modal({ title, open, onClose, wide, children, footer, headerActions }: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const tag = ((e.target as HTMLElement | null)?.tagName || '').toLowerCase()
      if (e.key === 'Escape' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
          </div>
          <div className="modal-header-actions">
            {headerActions}
          </div>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  )
}
