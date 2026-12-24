import { useRef, useState } from 'react'
import { api } from '../api/client'
import FilePicker from './FilePicker'
import type { Attachment } from '../types'

export default function AttachmentsPanel({
  ownerType, ownerId, kind, title, accept, items, onChanged, disabled
}: {
  ownerType: 'home_asset' | 'tech_asset'
  ownerId?: number
  kind: 'photo' | 'attachment'
  title: string
  accept?: string
  items: Attachment[]
  onChanged: () => void
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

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
    <div className="attachments-block">
      <h3>{title}</h3>
      {!ownerId && <div className="muted">Save this entry first to upload files.</div>}
      {ownerId && (
        <div className="upload-row">
          <FilePicker inputRef={inputRef} accept={accept} disabled={disabled || busy} onChange={upload} />
          {busy && <span className="muted">Working...</span>}
        </div>
      )}
      {error && <div className="error-banner" style={{marginTop:10}}>{error}</div>}

      {isPhoto ? (
        <div className="photo-grid">
          {filtered.map((a) => (
            <div className="photo-card" key={a.id}>
              <a href={api.downloadUrl(a.id)} target="_blank" rel="noreferrer">
                <img src={api.downloadUrl(a.id)} alt={a.original_name} loading="lazy" />
              </a>
              <div className="photo-caption">
                <a href={api.downloadUrl(a.id)} target="_blank" rel="noreferrer" title={a.original_name}>{a.original_name}</a>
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
