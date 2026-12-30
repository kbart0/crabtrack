import { useEffect, useState } from 'react'
import { api } from '../api/client'
import CategoryPill from '../components/CategoryPill'
import { TypePill } from '../components/Pills'
import type { Bill, HomeAsset, TechAsset } from '../types'

export default function Dashboard({
  onNavigate,
  onOpenItem,
}: {
  onNavigate: (t: 'home' | 'tech' | 'bills') => void
  onOpenItem: (t: 'home' | 'tech' | 'bills', id: number) => void
}) {
  const [home, setHome] = useState<HomeAsset[]>([])
  const [tech, setTech] = useState<TechAsset[]>([])
  const [bills, setBills] = useState<Bill[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    (async () => {
      try {
        const [h, t, b] = await Promise.all([
          api.get<HomeAsset[]>('/api/home-assets?archived=active&sort=name&dir=asc'),
          api.get<TechAsset[]>('/api/tech-assets?archived=active&sort=hostname&dir=asc'),
          api.get<Bill[]>('/api/bills?archived=active&sort=name&dir=asc'),
        ])
        setHome(h); setTech(t); setBills(b)
      } catch (e: any) {
        setError(e.message || 'Failed to load dashboard')
      }
    })()
  }, [])

  const monthlyTotal = bills
    .filter(b => b.frequency === 'Monthly')
    .reduce((sum, b) => sum + (Number(b.amount) || 0), 0)

  const recent = [
    ...home.map(h => ({ kind: 'home' as const, id: h.id!, type: 'Home Asset', name: h.name, category: h.category, updated: h.updated_at || h.created_at || '' })),
    ...tech.map(t => ({ kind: 'tech' as const, id: t.id!, type: 'Tech Asset', name: t.hostname, category: t.category, updated: t.updated_at || t.created_at || '' })),
    ...bills.map(b => ({ kind: 'bills' as const, id: b.id!, type: 'Bill', name: b.name, category: b.category, updated: b.updated_at || b.created_at || '' })),
  ]
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))
    .slice(0, 8)

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Dashboard</h2>
          <p>Quick overview of your tracked items.</p>
        </div>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="dashboard-cards">
        <div className="card" onClick={() => onNavigate('home')} style={{ cursor: 'pointer' }}>
          <div className="card-label">Active Home Assets</div>
          <div className="card-value text-home">{home.length}</div>
          <div className="card-sub">Appliances, furniture, tools, and more</div>
        </div>
        <div className="card" onClick={() => onNavigate('tech')} style={{ cursor: 'pointer' }}>
          <div className="card-label">Active Tech Assets</div>
          <div className="card-value text-tech">{tech.length}</div>
          <div className="card-sub">Devices, servers, network gear, and VMs</div>
        </div>
        <div className="card" onClick={() => onNavigate('bills')} style={{ cursor: 'pointer' }}>
          <div className="card-label">Active Bills</div>
          <div className="card-value text-bills">{bills.length}</div>
          <div className="card-sub">Recurring bill catalog entries</div>
        </div>
        <div className="card">
          <div className="card-label">Monthly Bills Total</div>
          <div className="card-value text-bills">${monthlyTotal.toFixed(2)}</div>
          <div className="card-sub">Sum of active bills with Monthly frequency (USD)</div>
        </div>
      </div>

      <div className="panel">
        <div className="toolbar">
          <div className="toolbar-left">
            <strong>Recently Updated</strong>
            <span className="muted">Latest active items across all sections (click to view)</span>
          </div>
        </div>
        <div className="table-wrap mobile-cards">
          <table className="recent-table">
            <thead className="plain-head">
              <tr>
                <th>Type</th>
                <th>Name</th>
                <th>Category</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={`${r.kind}-${r.id}`} className="clickable-row" onClick={() => onOpenItem(r.kind, r.id)}>
                  <td data-label="Type"><TypePill kind={r.kind} label={r.type} /></td>
                  <td data-label="Name" className="name-cell">{r.name}</td>
                  <td data-label="Category"><CategoryPill category={r.category} scope={r.kind === 'home' ? 'home_assets' : r.kind === 'tech' ? 'tech_assets' : 'bills'} /></td>
                  <td data-label="Updated" className="muted">{r.updated ? new Date(r.updated + (r.updated.endsWith('Z') ? '' : 'Z')).toLocaleString() : '-'}</td>
                </tr>
              ))}
              {recent.length === 0 && (
                <tr><td colSpan={4} className="empty">No items yet. Add your first home asset, tech asset, or bill.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
