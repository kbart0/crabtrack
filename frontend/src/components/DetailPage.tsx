import type { ReactNode } from 'react'

type Props = {
  title: string
  subtitle?: string
  onBack: () => void
  headerActions?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

export default function DetailPage({ title, subtitle, onBack, headerActions, footer, children }: Props) {
  return (
    <div className="detail-page">
      <div className="detail-header">
        <div className="detail-header-left">
          <button className="btn btn-secondary btn-small" type="button" onClick={onBack}>← Back</button>
          <div>
            <h2>{title}</h2>
            {subtitle && <div className="detail-subtitle">{subtitle}</div>}
          </div>
        </div>
        {headerActions && <div className="modal-header-actions">{headerActions}</div>}
      </div>
      <div className="detail-body panel">{children}</div>
      {footer && <div className="detail-footer">{footer}</div>}
    </div>
  )
}
