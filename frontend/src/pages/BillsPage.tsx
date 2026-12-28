import { useEffect, useState } from 'react'
import { api } from '../api/client'
import DetailPage from '../components/DetailPage'
import CreatableSelect from '../components/CreatableSelect'
import HistoryPanel from '../components/HistoryPanel'
import DataMenu from '../components/DataMenu'
import CsvImportModal from '../components/CsvImportModal'
import CategoryPill from '../components/CategoryPill'
import type { Bill, MetaOptions, HistoryEntry } from '../types'

type Props = { meta: MetaOptions; onMetaRefresh: () => void; openItemId?: number | null; openNonce?: number; onOpenConsumed?: () => void }

const empty = (): Bill => ({
  name: '',
  category: '',
  amount: 0,
  due_day: null,
  renewal_date: '',
  frequency: 'Monthly',
  autopay: false,
  notes: '',
  archived: false,
})

function fmtMoney(v?: number | null) {
  const n = Number(v ?? 0)
  if (Number.isNaN(n)) return '-'
  return n.toLocaleString(undefined, { style: 'currency', currency: 'USD' })
}

export default function BillsPage({ meta, onMetaRefresh, openItemId, openNonce, onOpenConsumed }: Props) {
  const [items, setItems] = useState<Bill[]>([])
  const [q, setQ] = useState('')
  const [archived, setArchived] = useState<'active' | 'archived' | 'all'>('active')
  const [sort, setSort] = useState('name')
  const [dir, setDir] = useState<'asc' | 'desc'>('asc')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [detailOpen, setDetailOpen] = useState(false)
  const [mode, setMode] = useState<'view' | 'edit' | 'create'>('view')
  const [current, setCurrent] = useState<Bill>(empty())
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
      setItems(await api.get<Bill[]>(`/api/bills?${params.toString()}`))
    } catch (e: any) { setError(e.message || 'Failed to load bills') }
    finally { setLoading(false) }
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
    try { setHistory(await api.get<HistoryEntry[]>(`/api/bills/${id}/history`)) }
    catch { setHistory([]) }
    finally { setHistoryLoading(false) }
  }
  const refreshCurrent = async (id: number) => {
    const fresh = await api.get<Bill>(`/api/bills/${id}`)
    setCurrent({ ...empty(), ...fresh })
    await fetchHistory(id)
  }

  const openNew = () => {
    setCurrent(empty())
    setHistory([])
    setModalError('')
    setMode('create')
    setDetailOpen(true)
  }
    const openView = async (itemOrId: Bill | number) => {
    setModalError('')
    try {
      const id = typeof itemOrId === 'number' ? itemOrId : itemOrId.id
      if (!id) return
      const fresh = await api.get<Bill>(`/api/bills/${id}`)
      setCurrent({ ...empty(), ...fresh })
      setMode('view'); setDetailOpen(true); fetchHistory(fresh.id!)
    } catch (e: any) { setError(e.message || 'Failed to load bill') }
  }
  useEffect(() => {
    if (openItemId) {
      openView(openItemId).finally(() => onOpenConsumed?.())
    }
  }, [openItemId, openNonce]) // eslint-disable-line

  const set = (key: keyof Bill, value: any) => setCurrent(c => ({ ...c, [key]: value }))

  const save = async () => {
    setSaving(true); setModalError('')
    try {
      const payload = {
        ...current,
        name: current.name.trim(),
        category: current.category.trim(),
        amount: Number(current.amount),
        due_day: current.due_day === null || current.due_day === ('' as any) ? null : Number(current.due_day),
        renewal_date: current.renewal_date || null,
        frequency: current.frequency?.trim() || 'Monthly',
        notes: current.notes || null,
      }
      if (!payload.name || !payload.category || payload.amount === null || Number.isNaN(payload.amount)) {
        throw new Error('Name, Category, and Amount are required.')
      }
      if (mode === 'create') {
        const created = await api.post<Bill>('/api/bills', payload)
        await onMetaRefresh(); await load(); await refreshCurrent(created.id!); setMode('view')
      } else if (mode === 'edit' && current.id) {
        await api.put<Bill>(`/api/bills/${current.id}`, payload)
        await onMetaRefresh(); await load(); await refreshCurrent(current.id); setMode('view')
      }
    } catch (e: any) { setModalError(e.message || 'Save failed') }
    finally { setSaving(false) }
  }

  const archiveToggle = async (item?: Bill) => {
    const target = item || current
    if (!target.id) return
    setModalError('')
    try {
      await api.post<Bill>(`/api/bills/${target.id}/${target.archived ? 'unarchive' : 'archive'}`)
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
    try { await Promise.all(ids.map(id => api.post(`/api/bills/${id}/${toArchived ? 'archive' : 'unarchive'}`))); setSelectedIds(new Set()); await load() }
    catch (e: any) { setError(e.message || 'Bulk action failed') }
  }

  const bulkDelete = async () => {
    const ids = items.filter(i => i.id && selectedIds.has(i.id)).map(i => i.id!)
    if (ids.length === 0) return
    if (!confirm(`Delete ${ids.length} selected item(s) permanently? This cannot be undone.`)) return
    setError('')
    try { await Promise.all(ids.map(id => api.del(`/api/bills/${id}`))); setSelectedIds(new Set()); await load(); await onMetaRefresh() }
    catch (e: any) { setError(e.message || 'Bulk delete failed') }
  }
  const remove = async () => {
    if (!current.id) return
    if (!confirm(`Delete "${current.name}" permanently? This cannot be undone.`)) return
    setSaving(true); setModalError('')
    try {
      await api.del(`/api/bills/${current.id}`)
      setDetailOpen(false); await load(); await onMetaRefresh()
    } catch (e: any) { setModalError(e.message || 'Delete failed') }
    finally { setSaving(false) }
  }

  const exportCsv = () => window.open(api.exportUrl('bills', { archived, q, sort, dir }), '_blank')

  const modalTitle = mode === 'create' ? 'Add Bill' : (mode === 'edit' ? `Edit: ${current.name || 'Bill'}` : (current.name || 'Bill'))

  return (
    <div>
      {!detailOpen && (<>
      <div className="page-header">
        <div>
          <h2>Bills</h2>
          <p>Catalog of recurring bills (no payment history).</p>
        </div>
        <div className="page-actions">
          <DataMenu onImport={() => setImportOpen(true)} onExport={exportCsv} />
          <button className="btn btn-bills" onClick={openNew}>+ Add Bill</button>
        </div>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="panel">
        <div className="toolbar">
          <div className="toolbar-left">
            <input className="search-input" placeholder="Search name, category, amount, notes..." value={q} onChange={e => setQ(e.target.value)} />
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
                <th className="sortable" onClick={() => toggleSort('amount')}>Amount <span className="sort-indicator">{ind('amount')}</span></th>
                <th className="sortable" onClick={() => toggleSort('frequency')}>Frequency <span className="sort-indicator">{ind('frequency')}</span></th>
                <th className="sortable" onClick={() => toggleSort('autopay')}>Autopay <span className="sort-indicator">{ind('autopay')}</span></th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className={`clickable-row ${item.archived ? 'row-archived' : ''} ${item.id && selectedIds.has(item.id) ? 'row-selected' : ''}`.trim()} onClick={() => openView(item)}>
                  <td className="check-col" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!item.id && selectedIds.has(item.id)} onChange={() => item.id && toggleSelect(item.id)} aria-label={`Select ${item.name}`} /></td>
                  <td className="card-title" data-label="Name">{item.name}</td>
                  <td data-label="Category"><CategoryPill category={item.category} /></td>
                  <td data-label="Amount">{fmtMoney(item.amount)}</td>
                  <td data-label="Frequency">{item.frequency}</td>
                  <td data-label="Autopay">{item.autopay ? <span className="pill pill-yes">Yes</span> : <span className="pill pill-no">No</span>}</td>
                  <td data-label="Status">{item.archived ? <span className="pill pill-archived">Archived</span> : <span className="pill">Active</span>}</td>
                </tr>
              ))}
              {!loading && items.length === 0 && <tr><td colSpan={7} className="empty">No bills found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      </>)}

      {detailOpen && <DetailPage
        title={modalTitle}
        subtitle="Bills"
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
            <span className="field-label">Name *</span>
            <input type="text" disabled={mode === 'view'} value={current.name} onChange={e => set('name', e.target.value)} />
          </label>
          <CreatableSelect label="Category" required value={current.category} options={meta.bills.category} disabled={mode === 'view'} onChange={v => set('category', v)} />

          <label className="field">
            <span className="field-label">Amount (USD) *</span>
            <input disabled={mode === 'view'} type="number" step="0.01" min="0" value={current.amount ?? ''} onChange={e => set('amount', e.target.value === '' ? ('' as any) : Number(e.target.value))} />
          </label>
          <CreatableSelect label="Frequency" value={current.frequency} options={meta.bills.frequency} disabled={mode === 'view'} onChange={v => set('frequency', v)} />

          <label className="field">
            <span className="field-label">Renewal Date</span>
            <input disabled={mode === 'view'} type="date" value={current.renewal_date || ''} onChange={e => set('renewal_date', e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Due Day (1-31)</span>
            <input disabled={mode === 'view'} type="number" min={1} max={31} value={current.due_day ?? ''} onChange={e => set('due_day', e.target.value === '' ? null : Number(e.target.value))} />
          </label>

          <div className="field">
            <span className="field-label">Autopay</span>
            <label className="checkbox-row" style={{paddingTop: 0}}>
              <input type="checkbox" disabled={mode === 'view'} checked={!!current.autopay} onChange={e => set('autopay', e.target.checked)} />
              <span>Autopay enabled</span>
            </label>
          </div>

          <label className="field full">
            <span className="field-label">Notes</span>
            <textarea disabled={mode === 'view'} value={current.notes || ''} onChange={e => set('notes', e.target.value)} />
          </label>
        </div>

        {current.id && <HistoryPanel entries={history} loading={historyLoading} />}
      </DetailPage>}

      <CsvImportModal
        open={importOpen}
        label="Bills"
        entity="bills"
        required="Name, Category, Amount"
        onClose={() => setImportOpen(false)}
        onImported={async () => { await load(); await onMetaRefresh() }}
      />
    </div>
  )
}
