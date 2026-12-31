import { useEffect, useState } from 'react'
import { api } from '../api/client'
import DetailPage from '../components/DetailPage'
import CreatableSelect from '../components/CreatableSelect'
import HistoryPanel from '../components/HistoryPanel'
import AttachmentsPanel from '../components/AttachmentsPanel'
import DataMenu from '../components/DataMenu'
import CsvImportModal from '../components/CsvImportModal'
import CategoryPill from '../components/CategoryPill'
import { LocationPill, StatusPill } from '../components/Pills'
import type { HomeAsset, MetaOptions, HistoryEntry } from '../types'

type Props = { meta: MetaOptions; onMetaRefresh: () => void; openItemId?: number | null; openNonce?: number; onOpenConsumed?: () => void }

const empty = (): HomeAsset => ({
  name: '',
  category: '',
  location: '',
  make: '',
  model: '',
  style: '',
  serial_number: '',
  purchased_from: '',
  purchase_price: null,
  purchase_date: '',
  lifetime_warranty: false,
  warranty_expires: '',
  warranty_details: '',
  url: '',
  notes: '',
  archived: false,
  attachments: [],
})

function fmtMoney(v?: number | null) {
  if (v === null || v === undefined || v === ('' as any)) return '-'
  const n = Number(v)
  if (Number.isNaN(n)) return '-'
  return n.toLocaleString(undefined, { style: 'currency', currency: 'USD' })
}
function fmtDate(v?: string | null) { return v ? v : '-' }
function display(v?: string | null) { return v && String(v).trim() ? v : '-' }

export default function HomeAssetsPage({ meta, onMetaRefresh, openItemId, openNonce, onOpenConsumed }: Props) {
  const [items, setItems] = useState<HomeAsset[]>([])
  const [q, setQ] = useState('')
  const [archived, setArchived] = useState<'active' | 'archived' | 'all'>('active')
  const [sort, setSort] = useState('name')
  const [dir, setDir] = useState<'asc' | 'desc'>('asc')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [detailOpen, setDetailOpen] = useState(false)
  const [mode, setMode] = useState<'view' | 'edit' | 'create'>('view')
  const [current, setCurrent] = useState<HomeAsset>(empty())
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
      const data = await api.get<HomeAsset[]>(`/api/home-assets?${params.toString()}`)
      setItems(data)
    } catch (e: any) {
      setError(e.message || 'Failed to load home assets')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { setSelectedIds(new Set()); load() }, [archived, sort, dir]) // eslint-disable-line
  useEffect(() => {
    const t = setTimeout(() => { setSelectedIds(new Set()); load() }, 250)
    return () => clearTimeout(t)
  }, [q]) // eslint-disable-line

  const toggleSort = (col: string) => {
    if (sort === col) setDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSort(col); setDir('asc') }
  }
  const ind = (col: string) => sort === col ? (dir === 'asc' ? '▲' : '▼') : '↕'

  const openNew = () => {
    setCurrent(empty())
    setHistory([])
    setModalError('')
    setMode('create')
    setDetailOpen(true)
  }

    const openView = async (itemOrId: HomeAsset | number) => {
    setModalError('')
    try {
      const id = typeof itemOrId === 'number' ? itemOrId : itemOrId.id
      if (!id) return
      const fresh = await api.get<HomeAsset>(`/api/home-assets/${id}`)
      setCurrent({ ...empty(), ...fresh, attachments: fresh.attachments || [] })
      setMode('view')
      setDetailOpen(true)
      fetchHistory(fresh.id!)
    } catch (e: any) {
      setError(e.message || 'Failed to load item')
    }
  }

  useEffect(() => {
    if (openItemId) {
      openView(openItemId).finally(() => onOpenConsumed?.())
    }
  }, [openItemId, openNonce]) // eslint-disable-line

  const fetchHistory = async (id: number) => {
    setHistoryLoading(true)
    try { setHistory(await api.get<HistoryEntry[]>(`/api/home-assets/${id}/history`)) }
    catch { setHistory([]) }
    finally { setHistoryLoading(false) }
  }

  const refreshCurrent = async (id: number) => {
    const fresh = await api.get<HomeAsset>(`/api/home-assets/${id}`)
    setCurrent({ ...empty(), ...fresh, attachments: fresh.attachments || [] })
    await fetchHistory(id)
  }

  const save = async () => {
    setSaving(true); setModalError('')
    try {
      const payload = {
        ...current,
        name: current.name.trim(),
        category: current.category.trim(),
        location: current.location.trim(),
        purchase_price: current.purchase_price === null || current.purchase_price === ('' as any) ? null : Number(current.purchase_price),
        purchase_date: current.purchase_date || null,
        warranty_expires: current.lifetime_warranty ? null : (current.warranty_expires || null),
        url: current.url?.trim() || null,
        make: current.make?.trim() || null,
        model: current.model?.trim() || null,
        style: current.style?.trim() || null,
        serial_number: current.serial_number?.trim() || null,
        purchased_from: current.purchased_from?.trim() || null,
        warranty_details: current.warranty_details || null,
        notes: current.notes || null,
      }
      if (!payload.name || !payload.category || !payload.location) {
        throw new Error('Name, Category, and Location are required.')
      }
      if (mode === 'create') {
        const created = await api.post<HomeAsset>('/api/home-assets', payload)
        await onMetaRefresh()
        await load()
        await refreshCurrent(created.id!)
        setMode('view')
      } else if (mode === 'edit' && current.id) {
        await api.put<HomeAsset>(`/api/home-assets/${current.id}`, payload)
        await onMetaRefresh()
        await load()
        await refreshCurrent(current.id)
        setMode('view')
      }
    } catch (e: any) {
      setModalError(e.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

    const archiveToggle = async (item?: HomeAsset) => {
    const target = item || current
    if (!target.id) return
    setModalError('')
    try {
      const url = `/api/home-assets/${target.id}/${target.archived ? 'unarchive' : 'archive'}`
      await api.post<HomeAsset>(url)
      await load()
      if (detailOpen && current.id === target.id) {
        await refreshCurrent(target.id)
      }
    } catch (e: any) {
      setModalError(e.message || 'Action failed')
    }
  }

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const allVisibleSelected = items.length > 0 && items.every(i => i.id && selectedIds.has(i.id))
  const toggleSelectAll = () => {
    setSelectedIds(prev => {
      if (items.length > 0 && items.every(i => i.id && prev.has(i.id))) return new Set()
      return new Set(items.map(i => i.id!).filter(Boolean))
    })
  }

  const bulkArchive = async (toArchived: boolean) => {
    const ids = items.filter(i => i.id && selectedIds.has(i.id)).filter(i => i.archived !== toArchived).map(i => i.id!)
    if (ids.length === 0) return
    setError('')
    try {
      await Promise.all(ids.map(id => api.post(`/api/home-assets/${id}/${toArchived ? 'archive' : 'unarchive'}`)))
      setSelectedIds(new Set())
      await load()
    } catch (e: any) { setError(e.message || 'Bulk action failed') }
  }

  const bulkDelete = async () => {
    const ids = items.filter(i => i.id && selectedIds.has(i.id)).map(i => i.id!)
    if (ids.length === 0) return
    if (!confirm(`Delete ${ids.length} selected item(s) permanently? This cannot be undone.`)) return
    setError('')
    try {
      await Promise.all(ids.map(id => api.del(`/api/home-assets/${id}`)))
      setSelectedIds(new Set())
      await load()
      await onMetaRefresh()
    } catch (e: any) { setError(e.message || 'Bulk delete failed') }
  }
  const remove = async () => {
    if (!current.id) return
    if (!confirm(`Delete "${current.name}" permanently? This cannot be undone.`)) return
    setSaving(true); setModalError('')
    try {
      await api.del(`/api/home-assets/${current.id}`)
      setDetailOpen(false)
      await load()
      await onMetaRefresh()
    } catch (e: any) {
      setModalError(e.message || 'Delete failed')
    } finally { setSaving(false) }
  }

  const exportCsv = () => {
    const url = api.exportUrl('home-assets', { archived, q, sort, dir })
    window.open(url, '_blank')
  }

  function set<K extends keyof HomeAsset>(key: K, value: HomeAsset[K]) {
    setCurrent(c => ({ ...c, [key]: value }))
  }

  const modalTitle = mode === 'create' ? 'Add Home Asset' : (mode === 'edit' ? `Edit: ${current.name || 'Home Asset'}` : (current.name || 'Home Asset'))
  const canEdit = mode !== 'view'

  return (
    <div>
      {!detailOpen && (<>
      <div className="page-header">
        <div>
          <h2>Home Assets</h2>
          <p>Track appliances, furniture, tools, and other home items.</p>
        </div>
        <div className="page-actions">
          <DataMenu onImport={() => setImportOpen(true)} onExport={exportCsv} />
          <button className="btn btn-home" type="button" onClick={() => { setCurrent(empty()); setHistory([]); setModalError(""); setMode("create"); setDetailOpen(true); }}>+ Add Home Asset</button>
        </div>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="panel">
        <div className="toolbar">
          <div className="toolbar-left">
            <input className="search-input" placeholder="Search name, category, location, make, model..." value={q} onChange={e => setQ(e.target.value)} />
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
                <th className="sortable" onClick={() => toggleSort('name')}>Name <span className="sort-indicator">{ind('name')}</span></th>
                <th className="sortable" onClick={() => toggleSort('category')}>Category <span className="sort-indicator">{ind('category')}</span></th>
                <th className="sortable" onClick={() => toggleSort('location')}>Location <span className="sort-indicator">{ind('location')}</span></th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className={`clickable-row ${item.archived ? 'row-archived' : ''} ${item.id && selectedIds.has(item.id) ? 'row-selected' : ''}`.trim()} onClick={() => openView(item)}>
                  <td className="check-col" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!item.id && selectedIds.has(item.id)} onChange={() => item.id && toggleSelect(item.id)} aria-label={`Select ${item.name}`} /></td>
                  <td className="card-title name-cell" data-label="Name">{item.name}</td>
                  <td data-label="Category"><CategoryPill category={item.category} scope="home_assets" /></td>
                  <td data-label="Location"><LocationPill location={item.location} scope="home_assets" /></td>
                  <td data-label="Status"><StatusPill archived={item.archived} /></td>
                </tr>
              ))}
              {!loading && items.length === 0 && (
                <tr><td colSpan={5} className="empty">No home assets found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>)}

      {detailOpen && <DetailPage
        title={modalTitle}
        subtitle="Home Assets"
        onBack={() => { if (!saving) setDetailOpen(false) }}
        headerActions={mode === 'view' ? (
          <>
            <button className="btn btn-primary btn-small" onClick={() => setMode('edit')}>Edit</button>
            <button className="btn btn-secondary btn-small" onClick={() => archiveToggle()} disabled={saving}>{current.archived ? 'Unarchive' : 'Archive'}</button>
            <button className="btn btn-danger btn-small" onClick={remove} disabled={saving}>Delete</button>
          </>
        ) : (
          <>
            <button className="btn btn-secondary btn-small" onClick={() => { if (mode === 'create') setDetailOpen(false); else { setMode('view'); if (current.id) refreshCurrent(current.id) } }} disabled={saving}>Cancel</button>
            <button className="btn btn-primary btn-small" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          </>
        )}
      >
        {error && <div className="error-banner">{error}</div>}
        {modalError && <div className="error-banner">{modalError}</div>}
        <div className="form-grid">
          <label className="field">
            <span className="field-label">Name *</span>
            <input type="text" disabled={!canEdit} value={current.name} onChange={e => set('name', e.target.value)} />
          </label>
          <CreatableSelect label="Category" required value={current.category} options={meta.home_assets.category} disabled={!canEdit} onChange={v => set('category', v)} />
          <CreatableSelect label="Location" required value={current.location} options={meta.home_assets.location} disabled={!canEdit} onChange={v => set('location', v)} />
          <label className="field">
            <span className="field-label">Make</span>
            <input type="text" disabled={!canEdit} value={current.make || ''} onChange={e => set('make', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Model</span>
            <input type="text" disabled={!canEdit} value={current.model || ''} onChange={e => set('model', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Style</span>
            <input type="text" disabled={!canEdit} value={current.style || ''} onChange={e => set('style', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Serial Number</span>
            <input type="text" className="mono" disabled={!canEdit} value={current.serial_number || ''} onChange={e => set('serial_number', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Purchased From</span>
            <input type="text" disabled={!canEdit} value={current.purchased_from || ''} onChange={e => set('purchased_from', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Purchase Price (USD)</span>
            <input disabled={!canEdit} type="number" step="0.01" min="0" value={current.purchase_price ?? ''} onChange={e => set('purchase_price', e.target.value === '' ? null : Number(e.target.value))} />
          </label>
          <label className="field">
            <span className="field-label">Purchase Date</span>
            <input
              disabled={!canEdit}
              type="date"
              className={!canEdit && !current.purchase_date ? 'date-view-empty' : undefined}
              value={current.purchase_date || ''}
              onChange={e => set('purchase_date', e.target.value)}
            />
          </label>

          <div className="field">
            <span className="field-label">Lifetime Warranty</span>
            <label className="checkbox-row" style={{paddingTop: 0}}>
              <input type="checkbox" disabled={!canEdit} checked={!!current.lifetime_warranty} onChange={e => set('lifetime_warranty', e.target.checked)} />
              <span>This item has a lifetime warranty</span>
            </label>
          </div>

          {!current.lifetime_warranty && (
            <label className="field">
              <span className="field-label">Warranty Expires</span>
              <input
                disabled={!canEdit}
                type="date"
                className={!canEdit && !current.warranty_expires ? 'date-view-empty' : undefined}
                value={current.warranty_expires || ''}
                onChange={e => set('warranty_expires', e.target.value)}
              />
            </label>
          )}

          <label className="field full">
            <span className="field-label">Warranty Details</span>
            <textarea disabled={!canEdit} value={current.warranty_details || ''} onChange={e => set('warranty_details', e.target.value)} />
          </label>

          <label className="field full">
            <span className="field-label">URL</span>
            {mode === 'view' ? (
              <div className="readonly-link mono">
                {current.url ? <a href={current.url} target="_blank" rel="noopener noreferrer">{current.url}</a> : <span className="muted">-</span>}
              </div>
            ) : (
              <input disabled={!canEdit} type="url" placeholder={canEdit ? 'https://...' : undefined} value={current.url || ''} onChange={e => set('url', e.target.value)} />
            )}
          </label>

          <label className="field full">
            <span className="field-label">Notes</span>
            <textarea disabled={!canEdit} value={current.notes || ''} onChange={e => set('notes', e.target.value)} />
          </label>
        </div>

        <AttachmentsPanel
          ownerType="home_asset"
          ownerId={current.id}
          kind="photo"
          title="Photos"
          accept="image/*"
          items={current.attachments || []}
          onChanged={() => current.id && refreshCurrent(current.id)}
          disabled={saving}
        />
        <AttachmentsPanel
          ownerType="home_asset"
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
        label="Home Assets"
        entity="home-assets"
        required="Name, Category, Location"
        onClose={() => setImportOpen(false)}
        onImported={async () => { await load(); await onMetaRefresh() }}
      />
    </div>
  )
}
