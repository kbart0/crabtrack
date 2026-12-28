import { useEffect, useState } from 'react'
import { api } from '../api/client'
import DetailPage from '../components/DetailPage'
import CreatableSelect from '../components/CreatableSelect'
import HistoryPanel from '../components/HistoryPanel'
import AttachmentsPanel from '../components/AttachmentsPanel'
import DataMenu from '../components/DataMenu'
import CsvImportModal from '../components/CsvImportModal'
import CategoryPill from '../components/CategoryPill'
import type { TechAsset, MetaOptions, HistoryEntry } from '../types'

type Props = { meta: MetaOptions; onMetaRefresh: () => void; openItemId?: number | null; openNonce?: number; onOpenConsumed?: () => void }

const empty = (): TechAsset => ({
  hostname: '',
  category: '',
  location: '',
  make: '',
  model: '',
  serial_number: '',
  ip_address: '',
  internal_dns: '',
  tailscale_ip: '',
  tailscale_dns: '',
  mac_address: '',
  os: '',
  cpu: '',
  ram: '',
  disk: '',
  notes: '',
  archived: false,
  attachments: [],
})

function display(v?: string | null) { return v && String(v).trim() ? v : '-' }

function NetworkCell({ item }: { item: TechAsset }) {
  const parts = [
    item.ip_address ? { label: 'IP', value: item.ip_address } : null,
    item.internal_dns ? { label: 'Internal', value: item.internal_dns } : null,
    item.tailscale_dns ? { label: 'TS', value: item.tailscale_dns } : null,
  ].filter(Boolean) as { label: string; value: string }[]
  if (parts.length === 0) return <span className="muted">-</span>
  return (
    <div style={{display:'flex', flexDirection:'column', gap:2}}>
      {parts.map((p, i) => <span key={i} style={{fontSize:13}}>{p.label}: <span className="mono">{p.value}</span></span>)}
    </div>
  )
}

export default function TechAssetsPage({ meta, onMetaRefresh, openItemId, openNonce, onOpenConsumed }: Props) {
  const [items, setItems] = useState<TechAsset[]>([])
  const [q, setQ] = useState('')
  const [archived, setArchived] = useState<'active' | 'archived' | 'all'>('active')
  const [sort, setSort] = useState('hostname')
  const [dir, setDir] = useState<'asc' | 'desc'>('asc')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [detailOpen, setDetailOpen] = useState(false)
  const [mode, setMode] = useState<'view' | 'edit' | 'create'>('view')
  const [current, setCurrent] = useState<TechAsset>(empty())
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [modalError, setModalError] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())

  const load = async () => {
    setLoading(true); setError('')
    try {
      const params = new URLSearchParams({ archived, sort, dir, q })
      const data = await api.get<TechAsset[]>(`/api/tech-assets?${params.toString()}`)
      setItems(data)
    } catch (e: any) {
      setError(e.message || 'Failed to load tech assets')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { setSelectedIds(new Set()); load() }, [archived, sort, dir]) // eslint-disable-line
  useEffect(() => { const t = setTimeout(() => { setSelectedIds(new Set()); load() }, 250); return () => clearTimeout(t) }, [q]) // eslint-disable-line

  const toggleSort = (col: string) => {
    if (sort === col) setDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSort(col); setDir('asc') }
  }
  const ind = (col: string) => sort === col ? (dir === 'asc' ? '▲' : '▼') : '↕'

  const fetchHistory = async (id: number) => {
    setHistoryLoading(true)
    try { setHistory(await api.get<HistoryEntry[]>(`/api/tech-assets/${id}/history`)) }
    catch { setHistory([]) }
    finally { setHistoryLoading(false) }
  }

  const refreshCurrent = async (id: number) => {
    const fresh = await api.get<TechAsset>(`/api/tech-assets/${id}`)
    setCurrent({ ...empty(), ...fresh, attachments: fresh.attachments || [] })
    await fetchHistory(id)
  }

  const openNew = () => {
    setCurrent(empty())
    setHistory([])
    setModalError('')
    setMode('create')
    setDetailOpen(true)
  }

    const openView = async (itemOrId: TechAsset | number) => {
    setModalError('')
    try {
      const id = typeof itemOrId === 'number' ? itemOrId : itemOrId.id
      if (!id) return
      const fresh = await api.get<TechAsset>(`/api/tech-assets/${id}`)
      setCurrent({ ...empty(), ...fresh, attachments: fresh.attachments || [] })
      setMode('view'); setDetailOpen(true); fetchHistory(fresh.id!)
    } catch (e: any) { setError(e.message || 'Failed to load item') }
  }

  useEffect(() => {
    if (openItemId) {
      openView(openItemId).finally(() => onOpenConsumed?.())
    }
  }, [openItemId, openNonce]) // eslint-disable-line

  const set = (key: keyof TechAsset, value: any) => setCurrent(c => ({ ...c, [key]: value }))

  const save = async () => {
    setSaving(true); setModalError('')
    try {
      const payload = {
        ...current,
        hostname: current.hostname.trim(),
        category: current.category.trim(),
        location: current.location.trim(),
        make: current.make?.trim() || null,
        model: current.model?.trim() || null,
        serial_number: current.serial_number?.trim() || null,
        ip_address: current.ip_address?.trim() || null,
        internal_dns: current.internal_dns?.trim() || null,
        tailscale_ip: current.tailscale_ip?.trim() || null,
        tailscale_dns: current.tailscale_dns?.trim() || null,
        mac_address: current.mac_address?.trim() || null,
        os: current.os?.trim() || null,
        cpu: current.cpu?.trim() || null,
        ram: current.ram?.trim() || null,
        disk: current.disk?.trim() || null,
        notes: current.notes || null,
      }
      if (!payload.hostname || !payload.category || !payload.location) throw new Error('Hostname, Category, and Location are required.')
      if (mode === 'create') {
        const created = await api.post<TechAsset>('/api/tech-assets', payload)
        await onMetaRefresh(); await load(); await refreshCurrent(created.id!); setMode('view')
      } else if (mode === 'edit' && current.id) {
        await api.put<TechAsset>(`/api/tech-assets/${current.id}`, payload)
        await onMetaRefresh(); await load(); await refreshCurrent(current.id); setMode('view')
      }
    } catch (e: any) { setModalError(e.message || 'Save failed') }
    finally { setSaving(false) }
  }

  const archiveToggle = async (item?: TechAsset) => {
    const target = item || current
    if (!target.id) return
    setModalError('')
    try {
      await api.post<TechAsset>(`/api/tech-assets/${target.id}/${target.archived ? 'unarchive' : 'archive'}`)
      await load()
      if (detailOpen && current.id === target.id) await refreshCurrent(target.id)
    } catch (e: any) { setModalError(e.message || 'Action failed') }
  }

  const toggleSelect = (id: number) => setSelectedIds(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const allVisibleSelected = items.length > 0 && items.every(i => i.id && selectedIds.has(i.id))
  const toggleSelectAll = () => setSelectedIds(prev => (items.length > 0 && items.every(i => i.id && prev.has(i.id))) ? new Set() : new Set(items.map(i => i.id!).filter(Boolean)))

  const bulkArchive = async (toArchived: boolean) => {
    const ids = items.filter(i => i.id && selectedIds.has(i.id)).filter(i => i.archived !== toArchived).map(i => i.id!)
    if (ids.length === 0) return
    setError('')
    try { await Promise.all(ids.map(id => api.post(`/api/tech-assets/${id}/${toArchived ? 'archive' : 'unarchive'}`))); setSelectedIds(new Set()); await load() }
    catch (e: any) { setError(e.message || 'Bulk action failed') }
  }

  const bulkDelete = async () => {
    const ids = items.filter(i => i.id && selectedIds.has(i.id)).map(i => i.id!)
    if (ids.length === 0) return
    if (!confirm(`Delete ${ids.length} selected item(s) permanently? This cannot be undone.`)) return
    setError('')
    try { await Promise.all(ids.map(id => api.del(`/api/tech-assets/${id}`))); setSelectedIds(new Set()); await load(); await onMetaRefresh() }
    catch (e: any) { setError(e.message || 'Bulk delete failed') }
  }
  const remove = async () => {
    if (!current.id) return
    if (!confirm(`Delete "${current.hostname}" permanently? This cannot be undone.`)) return
    setSaving(true); setModalError('')
    try {
      await api.del(`/api/tech-assets/${current.id}`)
      setDetailOpen(false); await load(); await onMetaRefresh()
    } catch (e: any) { setModalError(e.message || 'Delete failed') }
    finally { setSaving(false) }
  }

  const exportCsv = () => window.open(api.exportUrl('tech-assets', { archived, q, sort, dir }), '_blank')

  const modalTitle = mode === 'create' ? 'Add Tech Asset' : (mode === 'edit' ? `Edit: ${current.hostname || 'Tech Asset'}` : (current.hostname || 'Tech Asset'))

  return (
    <div>
      {!detailOpen && (<>
      <div className="page-header">
        <div>
          <h2>Tech Assets</h2>
          <p>Track computers, network gear, servers, and other tech.</p>
        </div>
        <div className="page-actions">
          <DataMenu onImport={() => setImportOpen(true)} onExport={exportCsv} />
          <button className="btn btn-tech" onClick={openNew}>+ Add Tech Asset</button>
        </div>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="panel">
        <div className="toolbar">
          <div className="toolbar-left">
            <input className="search-input" placeholder="Search hostname, category, location, IP, DNS..." value={q} onChange={e => setQ(e.target.value)} />
            <select className="select" value={archived} onChange={e => setArchived(e.target.value as any)}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All</option>
            </select>
          </div>
          <div className={`toolbar-right ${selectedIds.size > 0 ? 'has-selection' : ''}`}>
            <span className="muted toolbar-count">{loading ? 'Loading...' : `${items.length} item(s)`}</span>
            {selectedIds.size > 0 && (
              <>
                <span className="bulk-count">{selectedIds.size} selected</span>
                <div className="bulk-actions">
                  <button className="btn btn-secondary btn-small" onClick={() => bulkArchive(true)}>Archive</button>
                  <button className="btn btn-secondary btn-small" onClick={() => bulkArchive(false)}>Unarchive</button>
                  <button className="btn btn-danger btn-small" onClick={bulkDelete}>Delete</button>
                  <button className="btn btn-secondary btn-small" onClick={() => setSelectedIds(new Set())}>Clear</button>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="table-wrap mobile-cards">
          <table>
            <thead>
              <tr>
                <th className="check-col"><input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAll} aria-label="Select all" /></th>
                <th className="sortable" onClick={() => toggleSort('hostname')}>Hostname <span className="sort-indicator">{ind('hostname')}</span></th>
                <th className="sortable" onClick={() => toggleSort('category')}>Category <span className="sort-indicator">{ind('category')}</span></th>
                <th className="sortable" onClick={() => toggleSort('location')}>Location <span className="sort-indicator">{ind('location')}</span></th>
                <th>Network</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className={`clickable-row ${item.archived ? 'row-archived' : ''} ${item.id && selectedIds.has(item.id) ? 'row-selected' : ''}`.trim()} onClick={() => openView(item)}>
                  <td className="check-col" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!item.id && selectedIds.has(item.id)} onChange={() => item.id && toggleSelect(item.id)} aria-label={`Select ${item.hostname}`} /></td>
                  <td className="mono card-title name-cell" data-label="Hostname">{item.hostname}</td>
                  <td data-label="Category"><CategoryPill category={item.category} /></td>
                  <td data-label="Location">{item.location ? <span className="pill-location">{item.location}</span> : <span className="muted">-</span>}</td>
                  <td data-label="Network"><NetworkCell item={item} /></td>
                  <td data-label="Status"><span className="pill-rect">{item.archived ? 'Archived' : 'Active'}</span></td>
                </tr>
              ))}
              {!loading && items.length === 0 && <tr><td colSpan={6} className="empty">No tech assets found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      </>)}

      {detailOpen && <DetailPage
        title={modalTitle}
        subtitle="Tech Assets"
        onBack={() => { if (!saving) setDetailOpen(false) }}
        headerActions={mode !== 'create' ? (
          <>
            {mode === 'view' && <button className="btn btn-primary btn-small" onClick={() => setMode('edit')}>Edit</button>}
            <button className="btn btn-secondary btn-small" onClick={() => archiveToggle()} disabled={saving}>{current.archived ? 'Unarchive' : 'Archive'}</button>
            <button className="btn btn-danger btn-small" onClick={remove} disabled={saving}>Delete</button>
          </>
        ) : null}
        footer={mode === 'view' ? (
          <button className="btn btn-secondary" onClick={() => { if (!saving) setDetailOpen(false) }}>Back</button>
        ) : (
          <>
            <button className="btn btn-secondary" onClick={() => { if (mode === 'create') setDetailOpen(false); else { setMode('view'); if (current.id) refreshCurrent(current.id) } }} disabled={saving}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          </>
        )}
      >
        {error && <div className="error-banner">{error}</div>}
        {modalError && <div className="error-banner">{modalError}</div>}
        <div className="form-grid">
          <label className="field">
            <span className="field-label">Hostname *</span>
            <input type="text" className="mono" disabled={mode === 'view'} value={current.hostname} onChange={e => set('hostname', e.target.value)} />
          </label>
          <CreatableSelect label="Category" required value={current.category} options={meta.tech_assets.category} disabled={mode === 'view'} onChange={v => set('category', v)} />
          <CreatableSelect label="Location" required value={current.location} options={meta.tech_assets.location} disabled={mode === 'view'} onChange={v => set('location', v)} />
          <label className="field"><span className="field-label">Make</span><input type="text" disabled={mode === 'view'} value={current.make || ''} onChange={e => set('make', e.target.value)} /></label>
          <label className="field"><span className="field-label">Model</span><input type="text" disabled={mode === 'view'} value={current.model || ''} onChange={e => set('model', e.target.value)} /></label>
          <label className="field"><span className="field-label">Serial Number</span><input type="text" className="mono" disabled={mode === 'view'} value={current.serial_number || ''} onChange={e => set('serial_number', e.target.value)} /></label>

          <div className="section-title">Network</div>
          <label className="field"><span className="field-label">IP Address</span><input type="text" className="mono" disabled={mode === 'view'} value={current.ip_address || ''} onChange={e => set('ip_address', e.target.value)} placeholder={mode !== 'view' ? 'e.g. 192.168.1.10' : undefined} /></label>
          <label className="field"><span className="field-label">Internal DNS</span><input type="text" className="mono" disabled={mode === 'view'} value={current.internal_dns || ''} onChange={e => set('internal_dns', e.target.value)} placeholder={mode !== 'view' ? 'e.g. server.local.example.com' : undefined} /></label>
          <label className="field"><span className="field-label">Tailscale IP</span><input type="text" className="mono" disabled={mode === 'view'} value={current.tailscale_ip || ''} onChange={e => set('tailscale_ip', e.target.value)} placeholder={mode !== 'view' ? 'e.g. 100.x.y.z' : undefined} /></label>
          <label className="field"><span className="field-label">Tailscale DNS</span><input type="text" className="mono" disabled={mode === 'view'} value={current.tailscale_dns || ''} onChange={e => set('tailscale_dns', e.target.value)} placeholder={mode !== 'view' ? 'e.g. host.ts.net' : undefined} /></label>
          <label className="field"><span className="field-label">MAC Address</span><input type="text" className="mono" disabled={mode === 'view'} value={current.mac_address || ''} onChange={e => set('mac_address', e.target.value)} placeholder={mode !== 'view' ? 'e.g. AA:BB:CC:DD:EE:FF' : undefined} /></label>

          <div className="section-title">Hardware / OS</div>
          <label className="field"><span className="field-label">OS</span><input type="text" disabled={mode === 'view'} value={current.os || ''} onChange={e => set('os', e.target.value)} /></label>
          <label className="field"><span className="field-label">CPU</span><input type="text" disabled={mode === 'view'} value={current.cpu || ''} onChange={e => set('cpu', e.target.value)} /></label>
          <label className="field"><span className="field-label">RAM</span><input type="text" disabled={mode === 'view'} value={current.ram || ''} onChange={e => set('ram', e.target.value)} /></label>
          <label className="field"><span className="field-label">Disk</span><input type="text" disabled={mode === 'view'} value={current.disk || ''} onChange={e => set('disk', e.target.value)} /></label>

          <label className="field full"><span className="field-label">Notes</span><textarea disabled={mode === 'view'} value={current.notes || ''} onChange={e => set('notes', e.target.value)} /></label>
        </div>

        <AttachmentsPanel
          ownerType="tech_asset"
          ownerId={current.id}
          kind="attachment"
          title="Attachments"
          items={current.attachments || []}
          onChanged={() => current.id && refreshCurrent(current.id)}
          disabled={saving}
        />

        {current.id && <HistoryPanel entries={history} loading={historyLoading} />}
      </DetailPage>}

      <CsvImportModal
        open={importOpen}
        label="Tech Assets"
        entity="tech-assets"
        required="Hostname, Category, Location"
        onClose={() => setImportOpen(false)}
        onImported={async () => { await load(); await onMetaRefresh() }}
      />
    </div>
  )
}
