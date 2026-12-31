import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { BackupRestoreResult, BackupStatusInfo } from '../types'
import FilePicker from './FilePicker'
import Modal from './Modal'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

export default function BackupRestoreSection() {
  const [file, setFile] = useState<File | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState('')
  const [modalError, setModalError] = useState('')
  const [result, setResult] = useState<BackupRestoreResult | null>(null)
  const [status, setStatus] = useState<BackupStatusInfo | null>(null)
  const [downloadNote, setDownloadNote] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await api.get<BackupStatusInfo>('/api/backup/status'))
    } catch {
      // Safety-copy status is informational only; never block backup/restore controls on it.
    }
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current)
      if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current)
    }
  }, [])

  const handleExportClick = () => {
    setDownloadNote(true)
    if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current)
    downloadTimerRef.current = setTimeout(() => setDownloadNote(false), 12000)
  }

  const openConfirm = () => {
    if (!file) return
    setError('')
    setModalError('')
    setConfirmText('')
    setResult(null)
    setConfirmOpen(true)
  }

  const handleModalClose = useCallback(() => {
    if (restoring) return
    if (result) {
      window.location.reload()
      return
    }
    setConfirmOpen(false)
    setConfirmText('')
    setModalError('')
  }, [restoring, result])

  const doRestore = async () => {
    if (!file || confirmText !== 'RESTORE' || restoring) return
    setRestoring(true)
    setModalError('')
    try {
      const res = await api.restoreBackup<BackupRestoreResult>(file, confirmText)
      setResult(res)
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      void loadStatus()
      reloadTimerRef.current = setTimeout(() => {
        window.location.reload()
      }, 4000)
    } catch (e: any) {
      setModalError(e?.message || 'Restore failed')
    } finally {
      setRestoring(false)
    }
  }

  const preRestore = status?.pre_restore

  return (
    <>
      <section className="panel settings-panel backup-panel">
        <div className="settings-panel-head">
          <h3>
            <span className="settings-dot dot-backup" />
            Backup &amp; Restore
          </h3>
          <span className="settings-count" title="Backs up the entire app in one zip archive">Whole app (.zip)</span>
        </div>

        <div className="backup-columns">
          <div className="backup-col">
            <span className="field-label">Download a full backup</span>
            <p className="muted backup-desc">
              One <code>.zip</code> archive with your entire database and uploads folder: Home &amp; Tech Assets, Bills,
              photos, file attachments, History, archived items, categories/locations, and pill colors.
            </p>
            <div className="backup-actions">
              <a
                className="btn btn-primary btn-small"
                href="/api/backup/export"
                download
                onClick={handleExportClick}
              >
                Download Backup (.zip)
              </a>
            </div>
            {downloadNote && (
              <div className="muted backup-meta">
                Preparing your backup... the browser download will start as soon as the zip file is ready.
              </div>
            )}
            {preRestore?.exists && (
              <div className="muted backup-meta">
                Pre-restore safety copy on server ({formatBytes(preRestore.size_bytes)}
                {preRestore.modified_at ? `, ${new Date(preRestore.modified_at).toLocaleString()}` : ''}) —{' '}
                <a href="/api/backup/pre-restore" download>Download</a>
              </div>
            )}
          </div>

          <div className="backup-col">
            <span className="field-label">Restore from a backup</span>
            <div className="backup-warning">
              <strong>Full restore replaces everything currently on this instance</strong> (items, photos, files, History,
              and Settings) with the contents of the backup. A safety copy of your current data is saved on the server first.
            </div>
            <div className="field">
              <FilePicker
                inputRef={inputRef}
                accept=".zip,application/zip"
                disabled={restoring}
                label="Choose Backup (.zip)"
                onChange={(f) => {
                  setFile(f)
                  setError('')
                }}
              />
              {file && (
                <span className="muted mono backup-file-name">
                  {file.name} ({formatBytes(file.size)})
                </span>
              )}
            </div>
            {error && <div className="error-banner" style={{ marginBottom: 0 }}>{error}</div>}
            <div className="backup-actions">
              <button
                type="button"
                className="btn btn-danger btn-small"
                disabled={!file || restoring}
                onClick={openConfirm}
              >
                Restore Backup...
              </button>
            </div>
          </div>
        </div>
      </section>

      <Modal
        title={result ? 'Restore Complete' : 'Restore Backup (Full Replace)'}
        open={confirmOpen}
        onClose={handleModalClose}
        footer={
          result ? (
            <button type="button" className="btn btn-primary btn-small" onClick={() => window.location.reload()}>
              Reload Crab Track Now
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-secondary btn-small" onClick={handleModalClose} disabled={restoring}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-small"
                onClick={() => void doRestore()}
                disabled={restoring || !file || confirmText !== 'RESTORE'}
              >
                {restoring ? 'Restoring...' : 'Restore Backup'}
              </button>
            </>
          )
        }
      >
        {result ? (
          <div>
            <div className="success-banner">
              Your backup was restored successfully. Reloading Crab Track automatically in a few seconds so every page loads the restored data.
            </div>
            <div className="restore-summary">
              <div><strong>{result.restored.home_assets ?? 0}</strong> Home Assets</div>
              <div><strong>{result.restored.tech_assets ?? 0}</strong> Tech Assets</div>
              <div><strong>{result.restored.bills ?? 0}</strong> Bills</div>
              <div><strong>{result.restored.attachments ?? 0}</strong> Attachments / Photos</div>
              <div><strong>{result.restored.change_history ?? 0}</strong> History Entries</div>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              A pre-restore safety copy of the data that was replaced is saved on the server (also downloadable from Settings).
            </p>
            {result.warnings.length > 0 && (
              <div className="backup-warning" style={{ marginTop: 12, marginBottom: 0 }}>
                <strong>Notes:</strong>
                <ul className="restore-warning-list">
                  {result.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div>
            <p className="muted" style={{ marginTop: 0 }}>
              This will <strong>replace all current data</strong> on this Crab Track instance with the selected backup — not merge or add to it.
            </p>

            {file && (
              <div className="restore-file-box mono">
                {file.name} <span className="muted">({formatBytes(file.size)})</span>
              </div>
            )}

            <div className="backup-warning">
              <ul className="restore-warning-list">
                <li>All current Home Assets, Tech Assets, Bills, photos, attachments, History, and Settings are replaced.</li>
                <li>A pre-restore safety copy of the current data is saved on the server first (keeps the most recent restore).</li>
                <li>Other requests are paused briefly while files are swapped, and the page reloads afterward.</li>
              </ul>
            </div>

            <label className="field" style={{ marginTop: 14 }}>
              <span className="field-label">Type RESTORE (all caps) to confirm</span>
              <input
                type="text"
                value={confirmText}
                disabled={restoring}
                autoFocus
                autoComplete="off"
                onChange={(e) => setConfirmText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && confirmText === 'RESTORE' && !restoring) {
                    e.preventDefault()
                    void doRestore()
                  }
                }}
              />
            </label>

            {restoring && (
              <div className="restore-progress">
                <strong>Uploading and restoring...</strong> Do not close this window or restart the container.
                Large backups with many photos or attachments may take several minutes.
              </div>
            )}
            {modalError && <div className="error-banner" style={{ marginTop: 14, marginBottom: 0 }}>{modalError}</div>}
          </div>
        )}
      </Modal>
    </>
  )
}
