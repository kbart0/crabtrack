import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import FilePicker from './FilePicker'
import type { Attachment } from '../types'

export default function AttachmentsPanel({
  ownerType, ownerId, kind, title, accept, items, onChanged, disabled, embedded = false
}: {
  ownerType: 'home_asset' | 'tech_asset'
  ownerId?: number
  kind: 'photo' | 'attachment'
  title: string
  accept?: string
  items: Attachment[]
  onChanged: () => void
  disabled?: boolean
  embedded?: boolean
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Attachment | null>(null)

  useEffect(() => {
    if (!preview) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreview(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [preview])

  const upload = async (file: File | null) => {
    if (!file || !ownerId) return
    setBusy(true); setError('')
    try {
      await api.upload(`/api/${ownerType}/${ownerId}/attachments`, file, kind)
      if (inputRef.current) inputRef.current.value = ''
      onChanged()
    } catch (e: any) {
      setError(e.message || 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: number) => {
    if (!confirm('Delete this file?')) return
    setBusy(true); setError('')
    try {
      await api.del(`/api/attachments/${id}`)
      onChanged()
    } catch (e: any) {
      setError(e.message || 'Delete failed')
    } finally {
      setBusy(false)
    }
  }

  const isPhoto = kind === 'photo'
  const filtered = items.filter(i => i.kind === kind)

  return (
    <div className={embedded ? 'attachments-block attachments-embedded' : 'attachments-block'}>
      {!embedded && <h3>{title}</h3>}
      {!ownerId && <div className="muted">Save this entry first to upload files.</div>}
      {ownerId && (
        <div className="upload-row">
          <FilePicker inputRef={inputRef} accept={accept} disabled={disabled || busy} onChange={upload} />
          {busy && <span className="muted">Working...</span>}
        </div>
      )}
      {error && <div className="error-banner" style={{marginTop:10}}>{error}</div>}

      {isPhoto ? (
        <>
          <div className="photo-grid">
            {filtered.map((a) => (
              <div className="photo-card" key={a.id}>
                <button type="button" className="photo-thumb" onClick={() => setPreview(a)} aria-label={`Preview ${a.original_name}`}>
                  <img src={api.downloadUrl(a.id)} alt={a.original_name} loading="lazy" />
                </button>
                <div className="photo-caption">
                  <button type="button" className="photo-name-btn" onClick={() => setPreview(a)} title={a.original_name}>{a.original_name}</button>
                </div>
                {ownerId && !disabled && (
                  <div className="photo-actions">
                    <button className="btn btn-danger btn-small" onClick={() => remove(a.id)} disabled={busy}>Delete</button>
                  </div>
                )}
              </div>
            ))}
            {filtered.length === 0 && <div className="muted" style={{marginTop:10}}>No photos yet.</div>}
          </div>

          {preview && (
            <div className="modal-backdrop lightbox-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setPreview(null) }}>
              <div className="lightbox" role="dialog" aria-modal="true" aria-label={preview.original_name}>
                <div className="lightbox-header">
                  <div className="lightbox-title" title={preview.original_name}>{preview.original_name}</div>
                  <div className="lightbox-actions">
                    <a className="btn btn-secondary btn-small" href={api.downloadUrl(preview.id, true)} download={preview.original_name}>Download</a>
                    <button className="btn btn-secondary btn-small" type="button" onClick={() => setPreview(null)}>Close</button>
                  </div>
                </div>
                <div className="lightbox-body">
                  <img src={api.downloadUrl(preview.id)} alt={preview.original_name} className="lightbox-image" />
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <ul className="file-list">
          {filtered.map((a) => (
            <li className="file-item" key={a.id}>
              <div className="file-meta">
                <a className="file-name" href={api.downloadUrl(a.id)} target="_blank" rel="noreferrer">{a.original_name}</a>
                <span className="file-sub">{a.content_type || 'file'} · {(a.size_bytes / 1024).toFixed(1)} KB</span>
              </div>
              {ownerId && !disabled && <button className="btn btn-danger btn-small" onClick={() => remove(a.id)} disabled={busy}>Delete</button>}
            </li>
          ))}
          {filtered.length === 0 && <div className="muted">No attachments yet.</div>}
        </ul>
      )}
    </div>
  )
}
