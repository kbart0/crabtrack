import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import CategoryPill from '../components/CategoryPill'
import { LocationPill } from '../components/Pills'
import { PRESET_COLORS, defaultCategoryHex, pillStyleFromHex } from '../pillColors'
import type { PillOption, ScopeKey, SettingsData } from '../types'

type Props = {
  onMetaRefresh: () => Promise<void> | void
}

type OptionUpdateResponse = {
  option: PillOption
  updated_items: number
}

type ListSectionConfig = {
  scope: ScopeKey
  kind: 'category' | 'location'
  title: string
  subtitle: string
  addLabel: string
  placeholder: string
  accentClass: string
}

const LIST_SECTIONS: ListSectionConfig[] = [
  {
    scope: 'home_assets',
    kind: 'category',
    title: 'Home Asset Categories',
    subtitle: 'Category options and category pill colors for Home Assets.',
    addLabel: '+ Add Category',
    placeholder: 'New category name...',
    accentClass: 'btn-home',
  },
  {
    scope: 'home_assets',
    kind: 'location',
    title: 'Home Locations',
    subtitle: 'Location names for Home Assets. Location pills stay gray unless given a color.',
    addLabel: '+ Add Location',
    placeholder: 'New location name...',
    accentClass: 'btn-home',
  },
  {
    scope: 'tech_assets',
    kind: 'category',
    title: 'Tech Asset Categories',
    subtitle: 'Category options and category pill colors for Tech Assets.',
    addLabel: '+ Add Category',
    placeholder: 'New category name...',
    accentClass: 'btn-tech',
  },
  {
    scope: 'tech_assets',
    kind: 'location',
    title: 'Tech Locations',
    subtitle: 'Location names for Tech Assets. Location pills stay gray unless given a color.',
    addLabel: '+ Add Location',
    placeholder: 'New location name...',
    accentClass: 'btn-tech',
  },
  {
    scope: 'bills',
    kind: 'category',
    title: 'Bill Categories',
    subtitle: 'Category options and category pill colors for Bills.',
    addLabel: '+ Add Category',
    placeholder: 'New category name...',
    accentClass: 'btn-bills',
  },
]

const GENERAL_PILL_ITEMS: { key: string; label: string; sample: string; className: string; defaultHex: string }[] = [
  { key: 'status_active', label: 'Status — Active', sample: 'Active', className: 'pill-rect', defaultHex: '#475467' },
  { key: 'status_archived', label: 'Status — Archived', sample: 'Archived', className: 'pill-rect', defaultHex: '#475467' },
  { key: 'autopay_yes', label: 'Autopay — Yes', sample: 'Yes', className: 'pill-rect pill-rect-green', defaultHex: '#16a34a' },
  { key: 'autopay_no', label: 'Autopay — No', sample: 'No', className: 'pill-rect pill-rect-green', defaultHex: '#16a34a' },
  { key: 'frequency', label: 'Frequency (Bills)', sample: 'Monthly', className: 'pill-rect', defaultHex: '#475467' },
  { key: 'type_home', label: 'Type — Home Asset (Dashboard)', sample: 'Home Asset', className: 'pill pill-home', defaultHex: '#ea580c' },
  { key: 'type_tech', label: 'Type — Tech Asset (Dashboard)', sample: 'Tech Asset', className: 'pill pill-tech', defaultHex: '#2563eb' },
  { key: 'type_bills', label: 'Type — Bill (Dashboard)', sample: 'Bill', className: 'pill pill-bills', defaultHex: '#16a34a' },
]

function ColorControls({
  value,
  defaultHex,
  onSave,
  onPreview,
  disabled,
}: {
  value: string | null
  defaultHex: string
  onSave: (color: string | null) => void | Promise<void>
  onPreview?: (color: string | null) => void
  disabled?: boolean
}) {
  const [localColor, setLocalColor] = useState<string | null>(value)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { setLocalColor(value) }, [value])
  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current)
  }, [])

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const applyNow = (color: string | null) => {
    clearTimer()
    setLocalColor(color)
    onPreview?.(color)
    void onSave(color)
  }

  const pickerHex = (localColor || defaultHex || '#64748b').toLowerCase()

  return (
    <div className="color-controls">
      <div className="color-swatches">
        {PRESET_COLORS.map((c) => (
          <button
            key={c.hex}
            type="button"
            className={`color-swatch ${localColor && localColor.toLowerCase() === c.hex ? 'active' : ''}`.trim()}
            style={{ background: c.hex }}
            title={c.label}
            aria-label={`Use ${c.label}`}
            disabled={disabled}
            onClick={() => applyNow(c.hex)}
          />
        ))}
      </div>
      <input
        type="color"
        className="color-input"
        value={pickerHex}
        title="Pick a custom color"
        aria-label="Pick a custom color"
        disabled={disabled}
        onChange={(e) => {
          const hex = e.target.value.toLowerCase()
          setLocalColor(hex)
          onPreview?.(hex)
          clearTimer()
          timerRef.current = setTimeout(() => { void onSave(hex) }, 350)
        }}
      />
      {localColor !== null && (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={disabled}
          onClick={() => applyNow(null)}
          title="Use default color"
        >
          Default
        </button>
      )}
    </div>
  )
}

function OptionRow({
  opt,
  busy,
  onSaveColor,
  onRename,
  onDelete,
}: {
  opt: PillOption
  busy: boolean
  onSaveColor: (opt: PillOption, color: string | null) => Promise<void>
  onRename: (opt: PillOption, newName: string) => void
  onDelete: (opt: PillOption) => void
}) {
  const [draft, setDraft] = useState(opt.name)
  const [colorPreview, setColorPreview] = useState<string | null>(opt.color ?? null)

  useEffect(() => { setDraft(opt.name) }, [opt.name])
  useEffect(() => { setColorPreview(opt.color ?? null) }, [opt.color])

  const trimmed = draft.trim()
  const dirty = trimmed !== opt.name
  const previewName = trimmed || opt.name
  const defaultHex = opt.kind === 'category' ? defaultCategoryHex(previewName) : '#64748b'

  return (
    <div className="settings-option-row">
      <div className="settings-option-main">
        <input
          type="text"
          value={draft}
          maxLength={120}
          aria-label="Option name"
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && dirty && trimmed) {
              e.preventDefault()
              onRename(opt, trimmed)
            } else if (e.key === 'Escape') {
              setDraft(opt.name)
            }
          }}
        />
        {dirty && (
          <>
            <button type="button" className="btn btn-primary btn-small" disabled={busy || !trimmed} onClick={() => onRename(opt, trimmed)}>
              Rename
            </button>
            <button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => setDraft(opt.name)}>
              Cancel
            </button>
          </>
        )}
        <button type="button" className="btn btn-danger btn-small" disabled={busy} onClick={() => onDelete(opt)}>
          Remove
        </button>
      </div>
      <div className="settings-color-line">
        {opt.kind === 'category' ? (
          <CategoryPill category={previewName} scope={opt.scope} colorOverride={colorPreview} />
        ) : (
          <LocationPill location={previewName} scope={opt.scope} colorOverride={colorPreview} />
        )}
        <ColorControls
          value={opt.color ?? null}
          defaultHex={defaultHex}
          disabled={busy}
          onSave={(color) => onSaveColor(opt, color)}
          onPreview={setColorPreview}
        />
      </div>
    </div>
  )
}

function OptionSection({
  config,
  options,
  busyId,
  adding,
  onSaveColor,
  onRename,
  onDelete,
  onAdd,
}: {
  config: ListSectionConfig
  options: PillOption[]
  busyId: number | null
  adding: boolean
  onSaveColor: (opt: PillOption, color: string | null) => Promise<void>
  onRename: (opt: PillOption, newName: string) => void
  onDelete: (opt: PillOption) => void
  onAdd: (scope: ScopeKey, kind: 'category' | 'location', name: string) => Promise<boolean>
}) {
  const [newName, setNewName] = useState('')

  const submitAdd = async () => {
    const name = newName.trim()
    if (!name || adding) return
    const ok = await onAdd(config.scope, config.kind, name)
    if (ok) setNewName('')
  }

  return (
    <section className="panel settings-panel">
      <div className="settings-panel-head">
        <div>
          <h3>{config.title}</h3>
          <p className="settings-panel-sub">{config.subtitle}</p>
        </div>
        <span className="muted settings-count">{options.length}</span>
      </div>
      <div className="settings-option-list">
        {options.map((opt) => (
          <OptionRow
            key={opt.id}
            opt={opt}
            busy={busyId === opt.id}
            onSaveColor={onSaveColor}
            onRename={onRename}
            onDelete={onDelete}
          />
        ))}
        {options.length === 0 && <div className="muted settings-empty">No options yet. Add one below.</div>}
      </div>
      <div className="settings-add-row">
        <input
          type="text"
          value={newName}
          maxLength={120}
          placeholder={config.placeholder}
          aria-label={`Add to ${config.title}`}
          disabled={adding}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void submitAdd()
            }
          }}
        />
        <button type="button" className={`btn btn-small ${config.accentClass}`} disabled={adding || !newName.trim()} onClick={() => void submitAdd()}>
          {adding ? 'Adding...' : config.addLabel}
        </button>
      </div>
    </section>
  )
}

function GeneralColorRow({
  item,
  value,
  onSave,
}: {
  item: { key: string; label: string; sample: string; className: string; defaultHex: string }
  value: string | null
  onSave: (key: string, color: string | null) => void
}) {
  const [preview, setPreview] = useState<string | null>(value)
  useEffect(() => { setPreview(value) }, [value])

  return (
    <div className="general-color-row">
      <div className="general-color-label">
        <span>{item.label}</span>
        <span className={item.className} style={pillStyleFromHex(preview)}>{item.sample}</span>
      </div>
      <ColorControls
        value={value}
        defaultHex={item.defaultHex}
        onPreview={setPreview}
        onSave={(color) => onSave(item.key, color)}
      />
    </div>
  )
}

export default function SettingsPage({ onMetaRefresh }: Props) {
  const [data, setData] = useState<SettingsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [addingKey, setAddingKey] = useState('')
  const [resetting, setResetting] = useState(false)
  const reqCounters = useRef<Record<string, number>>({})

  useEffect(() => {
    (async () => {
      setLoading(true)
      try {
        setData(await api.get<SettingsData>('/api/settings'))
      } catch (e: any) {
        setError(e.message || 'Failed to load settings')
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (!success) return
    const t = setTimeout(() => setSuccess(''), 6000)
    return () => clearTimeout(t)
  }, [success])

  const nextReq = (key: string) => {
    const next = (reqCounters.current[key] || 0) + 1
    reqCounters.current[key] = next
    return next
  }

  const saveOptionColor = async (opt: PillOption, color: string | null) => {
    const req = nextReq(`opt-${opt.id}`)
    setError('')
    try {
      const res = await api.put<OptionUpdateResponse>(`/api/settings/options/${opt.id}`, { color })
      if (reqCounters.current[`opt-${opt.id}`] !== req) return
      setData((prev) => prev ? { ...prev, options: prev.options.map((o) => (o.id === opt.id ? res.option : o)) } : prev)
      await onMetaRefresh()
    } catch (e: any) {
      if (reqCounters.current[`opt-${opt.id}`] === req) setError(e.message || 'Failed to update pill color')
    }
  }

  const renameOption = async (opt: PillOption, newName: string) => {
    if (newName === opt.name) return
    const ok = window.confirm(
      `Rename "${opt.name}" to "${newName}"?\n\nExisting items in this section that use "${opt.name}" will also be updated (and the change recorded in their History).`
    )
    if (!ok) return
    setBusyId(opt.id)
    setError('')
    try {
      const res = await api.put<OptionUpdateResponse>(`/api/settings/options/${opt.id}`, { name: newName })
      setData((prev) => {
        if (!prev) return prev
        const options = prev.options.map((o) => (o.id === opt.id ? res.option : o)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        return { ...prev, options }
      })
      await onMetaRefresh()
      const extra = res.updated_items > 0 ? ` — updated ${res.updated_items} existing item(s).` : ' — no existing items used this value.'
      setSuccess(`Renamed "${opt.name}" to "${res.option.name}"${extra}`)
    } catch (e: any) {
      setError(e.message || 'Failed to rename option')
    } finally {
      setBusyId(null)
    }
  }

  const deleteOption = async (opt: PillOption) => {
    const ok = window.confirm(
      `Remove "${opt.name}" from the ${opt.kind} list?\n\nExisting items keep their current value, but "${opt.name}" will no longer appear in dropdown choices.`
    )
    if (!ok) return
    setBusyId(opt.id)
    setError('')
    try {
      await api.del<{ ok: boolean }>(`/api/settings/options/${opt.id}`)
      setData((prev) => prev ? { ...prev, options: prev.options.filter((o) => o.id !== opt.id) } : prev)
      await onMetaRefresh()
      setSuccess(`Removed "${opt.name}" from the list. Existing items were not changed.`)
    } catch (e: any) {
      setError(e.message || 'Failed to remove option')
    } finally {
      setBusyId(null)
    }
  }

  const addOption = async (scope: ScopeKey, kind: 'category' | 'location', name: string): Promise<boolean> => {
    const key = `${scope}:${kind}`
    setAddingKey(key)
    setError('')
    try {
      const created = await api.post<PillOption>('/api/settings/options', { scope, kind, name })
      setData((prev) => {
        if (!prev) return prev
        const options = [...prev.options, created].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        return { ...prev, options }
      })
      await onMetaRefresh()
      setSuccess(`Added "${created.name}".`)
      return true
    } catch (e: any) {
      setError(e.message || 'Failed to add option')
      return false
    } finally {
      setAddingKey('')
    }
  }

  const saveGeneralColor = (key: string, color: string | null) => {
    setData((prev) => prev ? { ...prev, pill_colors: { ...prev.pill_colors, [key]: color } } : prev)
    const req = nextReq(`gen-${key}`)
    void (async () => {
      try {
        await api.put<{ pill_colors: Record<string, string | null> }>('/api/settings/pill-colors', { colors: { [key]: color } })
        if (reqCounters.current[`gen-${key}`] !== req) return
        setError('')
        await onMetaRefresh()
      } catch (e: any) {
        if (reqCounters.current[`gen-${key}`] === req) setError(e.message || 'Failed to update pill color')
      }
    })()
  }

  const resetAllColors = async () => {
    if (!window.confirm('Reset all pill colors to their defaults? Names and items will not be changed.')) return
    setResetting(true)
    setError('')
    try {
      const fresh = await api.post<SettingsData>('/api/settings/reset-colors')
      setData(fresh)
      await onMetaRefresh()
      setSuccess('All pill colors were reset to their defaults.')
    } catch (e: any) {
      setError(e.message || 'Failed to reset colors')
    } finally {
      setResetting(false)
    }
  }

  const optionsFor = (scope: ScopeKey, kind: 'category' | 'location') =>
    (data?.options || []).filter((o) => o.scope === scope && o.kind === kind)

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Settings</h2>
          <p>Customize categories, location names, and pill colors.</p>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {success && <div className="success-banner">{success}</div>}

      <div className="panel settings-info">
        <div className="settings-info-title">How these settings work</div>
        <ul>
          <li>Color changes (preset swatches, custom color picker, or <strong>Default</strong>) save immediately and apply across all tables and the Dashboard.</li>
          <li><strong>Rename</strong> updates the option name and also updates existing items in that section that use it (recorded in each item's History). You can also press Enter after editing a name.</li>
          <li><strong>Remove</strong> removes the name from dropdown choices only — existing items keep their current value. Custom values entered via forms or CSV import are added here automatically.</li>
          <li>Click <strong>Default</strong> on a row to return that pill to its built-in color (colored by category for Category pills, gray for Location/Status/Frequency).</li>
        </ul>
      </div>

      {loading ? (
        <div className="panel settings-panel"><span className="muted">Loading settings...</span></div>
      ) : (
        <div className="settings-grid">
          {LIST_SECTIONS.map((cfg) => (
            <OptionSection
              key={`${cfg.scope}-${cfg.kind}`}
              config={cfg}
              options={optionsFor(cfg.scope, cfg.kind)}
              busyId={busyId}
              adding={addingKey === `${cfg.scope}:${cfg.kind}`}
              onSaveColor={saveOptionColor}
              onRename={(opt, name) => { void renameOption(opt, name) }}
              onDelete={(opt) => { void deleteOption(opt) }}
              onAdd={addOption}
            />
          ))}
          <section className="panel settings-panel settings-panel-wide">
            <div className="settings-panel-head">
              <div>
                <h3>Other Pill Colors</h3>
                <p className="settings-panel-sub">Status, Autopay, Frequency, and Dashboard type pills. Click Default on any row to restore its original style.</p>
              </div>
              <button type="button" className="btn btn-secondary btn-small" disabled={resetting} onClick={() => void resetAllColors()}>
                {resetting ? 'Resetting...' : 'Reset All Pill Colors'}
              </button>
            </div>
            <div className="general-color-grid">
              {GENERAL_PILL_ITEMS.map((item) => (
                <GeneralColorRow
                  key={item.key}
                  item={item}
                  value={data?.pill_colors?.[item.key] ?? null}
                  onSave={saveGeneralColor}
                />
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
