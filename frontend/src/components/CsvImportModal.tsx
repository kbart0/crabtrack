import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { ImportResult } from '../types'
import Modal from './Modal'
import FilePicker from './FilePicker'

type Props = {
  open: boolean
  label: string
  entity: 'home-assets' | 'tech-assets' | 'bills'
  required: string
  onClose: () => void
  onImported: () => void
}

export default function CsvImportModal({ open, label, entity, required, onClose, onImported }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const reset = () => {
    setFile(null)
    setError('')
    setResult(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  useEffect(() => {
    if (open) reset()
  }, [open])

  const doImport = async () => {
    if (!file) return
    setImporting(true)
    setError('')
    setResult(null)
    try {
      const res = await api.importCsv<ImportResult>(entity, file)
      setResult(res)
      await onImported()
      if (res.imported > 0) {
        setFile(null)
        if (inputRef.current) inputRef.current.value = ''
      }
    } catch (e: any) {
      setError(e.message || 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal
      title={`Import CSV — ${label}`}
      open={open}
      onClose={() => { if (!importing) onClose() }}
      footer={
        result ? (
          <button className="btn btn-secondary btn-small" onClick={onClose}>Close</button>
        ) : (
          <>
            <button className="btn btn-secondary btn-small" onClick={onClose} disabled={importing}>Cancel</button>
            <button className="btn btn-primary btn-small" onClick={doImport} disabled={importing || !file}>
              {importing ? 'Importing...' : 'Import CSV'}
            </button>
          </>
        )
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        Select a CSV file with column names matching <strong>Export CSV</strong> (spaces or underscores both work).
        Required columns: <strong>{required}</strong>. Valid rows are added as new entries; rows with errors are skipped.
      </p>

      <div className="field">
        <span className="field-label">CSV file</span>
        <FilePicker
          inputRef={inputRef}
          accept=".csv,text/csv"
          disabled={importing}
          onChange={(f) => {
            setFile(f)
            setError('')
            setResult(null)
          }}
        />
        {file && <span className="muted mono" style={{ fontSize: 12 }}>{file.name}</span>}
      </div>

      {error && <div className="error-banner" style={{ marginTop: 14, marginBottom: 0 }}>{error}</div>}

      {result && (
        <div style={{ marginTop: 16 }}>
          <div className="success-banner" style={{ marginBottom: 0 }}>
            Imported <strong>{result.imported}</strong> row(s).
            {result.skipped > 0 && <> Skipped <strong>{result.skipped}</strong> row(s) with errors below.</>}
          </div>
          {result.errors.length > 0 && (
            <div className="import-errors">
              <div className="field-label" style={{ marginBottom: 6 }}>Skipped rows</div>
              <ul>
                {result.errors.map((err, idx) => (
                  <li key={idx}><strong>Row {err.row}:</strong> {err.reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
