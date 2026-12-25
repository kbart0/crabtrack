import { useEffect, useState } from 'react'
import { api } from '../api/client'
import Modal from './Modal'
import pkg from '../../package.json'

type AboutInfo = {
  name: string
  version: string
  license: string
  license_url: string
  components: Record<string, string>
  started_at: string
  uptime_seconds: number
  database: { path: string; size_bytes: number | null }
  upload_dir: string
}

const CODEBERG_URL = 'https://codeberg.org/kbart/crabtrack'
const LICENSE_URL = 'https://www.gnu.org/licenses/agpl-3.0.html'

function fmtSize(bytes?: number | null) {
  if (bytes === null || bytes === undefined) return 'unknown'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function fmtUptime(seconds?: number) {
  if (seconds === undefined || seconds < 0) return '-'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (d) return `${d}d ${h}h ${m}m`
  if (h) return `${h}h ${m}m`
  return `${m}m`
}

function fmtStarted(iso?: string) {
  if (!iso) return '-'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}

export default function AboutModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [info, setInfo] = useState<AboutInfo | null>(null)
  const [error, setError] = useState('')
  const [health, setHealth] = useState<'loading' | 'ok' | 'error'>('loading')

  useEffect(() => {
    if (!open) return
    let active = true
    setError('')
    setHealth('loading')
    api.get<AboutInfo>('/api/about')
      .then((data) => { if (active) setInfo(data) })
      .catch((e: any) => { if (active) setError(e.message || 'Could not load application info') })
    api.get<{ status: string }>('/health')
      .then((res) => { if (active) setHealth(res.status === 'ok' ? 'ok' : 'error') })
      .catch(() => { if (active) setHealth('error') })
    return () => { active = false }
  }, [open])

  const appVersion = info?.version || pkg.version
  const components = {
    ...(info?.components || {}),
    React: __REACT_VERSION__,
    Vite: __VITE_VERSION__,
  }
  const diagnostics = info ? {
    'API health': health === 'loading' ? 'Checking...' : (health === 'ok' ? 'OK' : 'Unavailable'),
    'Started': fmtStarted(info.started_at),
    'Uptime': fmtUptime(info.uptime_seconds),
    'Database': `${info.database?.path || '-'} · ${fmtSize(info.database?.size_bytes)}`,
    'Uploads': info.upload_dir || '-',
  } : {}

  return (
    <Modal
      title="About Crab Track"
      open={open}
      onClose={onClose}
      footer={
        <>
          <a className="btn btn-secondary" href={CODEBERG_URL} target="_blank" rel="noopener noreferrer">Codeberg</a>
          <button className="btn btn-primary" type="button" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="about-app">
        <div className="about-title">Crab Track</div>
        <div className="about-version">Version {appVersion}</div>
        <p className="muted" style={{ margin: '10px 0 0' }}>
          A lightweight, self-hosted tracker for home assets, tech assets, and recurring bills.
        </p>
        <div style={{ marginTop: 8, fontSize: 13 }}>
          License: <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">GNU Affero General Public License v3.0 (AGPLv3)</a>
        </div>
      </div>

      <h3 className="about-section-title">Components</h3>
      {error && <div className="error-banner">{error}</div>}
      {!info && !error && <div className="muted">Loading component versions...</div>}
      <table className="about-table">
        <tbody>
          {Object.entries(components).map(([name, version]) => (
            <tr key={name}>
              <th>{name}</th>
              <td className="mono">{version}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {info && (
        <>
          <h3 className="about-section-title">Diagnostics</h3>
          <table className="about-table">
            <tbody>
              {Object.entries(diagnostics).map(([label, value]) => (
                <tr key={label}>
                  <th>{label}</th>
                  <td className="mono">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Modal>
  )
}
