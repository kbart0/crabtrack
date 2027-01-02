import { useEffect, useMemo, useState } from 'react'
import Dashboard from './pages/Dashboard'
import HomeAssetsPage from './pages/HomeAssetsPage'
import TechAssetsPage from './pages/TechAssetsPage'
import BillsPage from './pages/BillsPage'
import SettingsPage from './pages/SettingsPage'
import BackupRestorePage from './pages/BackupRestorePage'
import Icon from './components/Icons'
import AboutModal from './components/AboutModal'
import { api } from './api/client'
import { PillColorsContext } from './pillContext'
import type { MetaOptions } from './types'
import pkg from '../package.json'

type Tab = 'dashboard' | 'home' | 'tech' | 'bills' | 'settings_customization' | 'settings_backup'

const emptyMeta: MetaOptions = {
  home_assets: { category: ['Appliance', 'Electronic', 'Furniture', 'Other', 'Tool'], location: ['Basement', 'Bedroom', 'Full Bathroom', 'Garage', 'Half Bathroom', 'Hall Closet', 'Kitchen', 'Living Room', 'Office'] },
  tech_assets: { category: ['Computer', 'IOT', 'Network', 'Portable', 'Server', 'Virtual'], location: ['Basement', 'Cloud', 'Kitchen', 'Living Room', 'Office'] },
  bills: { category: ['Dev', 'Home', 'Insurance', 'Media', 'Payment', 'Shopping', 'Software', 'Utility', 'Work'], frequency: ['As You Go', 'Every 2 Weeks', 'Monthly', 'Quarterly', 'Yearly'] },
}

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard')
  const [assetsOpen, setAssetsOpen] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [meta, setMeta] = useState<MetaOptions>(emptyMeta)
  const [openRequest, setOpenRequest] = useState<{ tab: 'home' | 'tech' | 'bills'; id: number; nonce: number } | null>(null)

  const navTo = (t: Tab) => { setTab(t); setOpenRequest(null); setMobileNavOpen(false) }

  const refreshMeta = async () => {
    try {
      const m = await api.get<MetaOptions>('/api/meta/options')
      setMeta(m)
    } catch {
      // keep defaults
    }
  }

  useEffect(() => { refreshMeta() }, [])

  const openItem = (t: 'home' | 'tech' | 'bills', id: number) => {
    setTab(t)
    if (t === 'home' || t === 'tech') setAssetsOpen(true)
    setMobileNavOpen(false)
    setOpenRequest({ tab: t, id, nonce: Date.now() })
  }

  const clearOpenRequest = () => setOpenRequest(null)

  const pillColorConfig = useMemo(() => ({
    categoryColors: meta.category_colors || {},
    locationColors: meta.location_colors || {},
    pillColors: meta.pill_colors || {},
  }), [meta])

  return (
    <PillColorsContext.Provider value={pillColorConfig}>
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-crab" aria-hidden="true">🦀</span>
          <h1>Crab Track</h1>
          <button className="sidebar-version mobile-version" type="button" onClick={() => setAboutOpen(true)} title="About Crab Track">
            v{pkg.version}
          </button>
          <button className="mobile-menu-btn" type="button" aria-label="Toggle navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(o => !o)}>
            <Icon name="menu" />
          </button>
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <button
            className={`sidebar-item ${tab === 'dashboard' ? 'active' : ''}`}
            type="button"
            onClick={() => navTo('dashboard')}
          >
            <Icon name="dashboard" />
            <span>Dashboard</span>
          </button>
          <div className="sidebar-group">
            <button
              className={`sidebar-item ${tab === 'home' || tab === 'tech' ? 'group-active' : ''}`}
              type="button"
              aria-expanded={assetsOpen}
              onClick={() => setAssetsOpen(o => !o)}
            >
              <Icon name="assets" />
              <span>Assets</span>
              <span className={`group-caret ${assetsOpen ? 'open' : ''}`} aria-hidden="true">▸</span>
            </button>
            {assetsOpen && (
              <div className="sidebar-subitems">
                <button
                  className={`sidebar-item subitem ${tab === 'home' ? 'active' : ''}`}
                  type="button"
                  onClick={() => navTo('home')}
                >
                  <Icon name="home" size={16} />
                  <span>Home</span>
                </button>
                <button
                  className={`sidebar-item subitem ${tab === 'tech' ? 'active' : ''}`}
                  type="button"
                  onClick={() => navTo('tech')}
                >
                  <Icon name="tech" size={16} />
                  <span>Tech</span>
                </button>
              </div>
            )}
          </div>
          <button
            className={`sidebar-item ${tab === 'bills' ? 'active' : ''}`}
            type="button"
            onClick={() => navTo('bills')}
          >
            <Icon name="bills" />
            <span>Bills</span>
          </button>
          <div className="sidebar-group">
            <button
              className={`sidebar-item ${tab === 'settings_customization' || tab === 'settings_backup' ? 'group-active' : ''}`}
              type="button"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen(o => !o)}
            >
              <Icon name="settings" />
              <span>Settings</span>
              <span className={`group-caret ${settingsOpen ? 'open' : ''}`} aria-hidden="true">▸</span>
            </button>
            {settingsOpen && (
              <div className="sidebar-subitems">
                <button
                  className={`sidebar-item subitem ${tab === 'settings_customization' ? 'active' : ''}`}
                  type="button"
                  onClick={() => navTo('settings_customization')}
                >
                  <Icon name="customize" size={16} />
                  <span>Customization</span>
                </button>
                <button
                  className={`sidebar-item subitem ${tab === 'settings_backup' ? 'active' : ''}`}
                  type="button"
                  onClick={() => navTo('settings_backup')}
                >
                  <Icon name="backup" size={16} />
                  <span>Backup &amp; Restore</span>
                </button>
              </div>
            )}
          </div>
        </nav>
        <div className="sidebar-footer">
          <button className="sidebar-version" type="button" onClick={() => setAboutOpen(true)} title="About Crab Track">
            v{pkg.version}
          </button>
        </div>
      </aside>
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <main className="page">
        {tab === 'dashboard' && <Dashboard onNavigate={(t) => navTo(t)} onOpenItem={openItem} />}
        {tab === 'home' && <HomeAssetsPage meta={meta} onMetaRefresh={refreshMeta} openItemId={openRequest?.tab === 'home' ? openRequest.id : null} openNonce={openRequest?.tab === 'home' ? openRequest.nonce : undefined} onOpenConsumed={clearOpenRequest} />}
        {tab === 'tech' && <TechAssetsPage meta={meta} onMetaRefresh={refreshMeta} openItemId={openRequest?.tab === 'tech' ? openRequest.id : null} openNonce={openRequest?.tab === 'tech' ? openRequest.nonce : undefined} onOpenConsumed={clearOpenRequest} />}
        {tab === 'bills' && <BillsPage meta={meta} onMetaRefresh={refreshMeta} openItemId={openRequest?.tab === 'bills' ? openRequest.id : null} openNonce={openRequest?.tab === 'bills' ? openRequest.nonce : undefined} onOpenConsumed={clearOpenRequest} />}
        {tab === 'settings_customization' && <SettingsPage onMetaRefresh={refreshMeta} />}
        {tab === 'settings_backup' && <BackupRestorePage />}
      </main>
    </div>
    </PillColorsContext.Provider>
  )
}
