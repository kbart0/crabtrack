import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import BackupRestoreSection from '../components/BackupRestoreSection'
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
  kindLabel: string
  pickLabel: string
  addLabel: string
  placeholder: string
  accentClass: string
  dotClass: string
}

const LIST_SECTIONS: ListSectionConfig[] = [
  {
    scope: 'home_assets',
    kind: 'category',
    title: 'Home Asset Categories',
    kindLabel: 'category',
    pickLabel: 'Choose a Home Assets category',
    addLabel: '+ Add',
    placeholder: 'Add new category...',
    accentClass: 'btn-home',
    dotClass: 'dot-home',
  },
  {
    scope: 'home_assets',
    kind: 'location',
    title: 'Home Locations',
    kindLabel: 'location',
    pickLabel: 'Choose a Home Assets location',
    addLabel: '+ Add',
    placeholder: 'Add new location...',
    accentClass: 'btn-home',
    dotClass: 'dot-home',
  },
  {
    scope: 'tech_assets',
    kind: 'category',
    title: 'Tech Asset Categories',
    kindLabel: 'category',
    pickLabel: 'Choose a Tech Assets category',
    addLabel: '+ Add',
    placeholder: 'Add new category...',
    accentClass: 'btn-tech',
    dotClass: 'dot-tech',
  },
  {
    scope: 'tech_assets',
    kind: 'location',
    title: 'Tech Locations',
    kindLabel: 'location',
    pickLabel: 'Choose a Tech Assets location',
    addLabel: '+ Add',
    placeholder: 'Add new location...',
    accentClass: 'btn-tech',
    dotClass: 'dot-tech',
  },
  {
    scope: 'bills',
    kind: 'category',
    title: 'Bill Categories',
    kindLabel: 'category',
    pickLabel: 'Choose a Bill category',
    addLabel: '+ Add',
    placeholder: 'Add new category...',
    accentClass: 'btn-bills',
    dotClass: 'dot-bills',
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

function compareNames(a: string, b: string): number {
  const al = a.toLowerCase()
  const bl = b.toLowerCase()
  return al < bl ? -1 : al > bl ? 1 : 0
}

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

function OptionEditor({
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

  useEffect(() => { setDraft(opt.name) }, [opt.id, opt.name])
  useEffect(() => { setColorPreview(opt.color ?? null) }, [opt.color])

  const trimmed = draft.trim()
  const dirty = trimmed !== opt.name
  const previewName = trimmed || opt.name
  const defaultHex = opt.kind === 'category' ? defaultCategoryHex(previewName) : '#64748b'

  return (
    <div className="settings-editor">
      <div className="settings-preview-row">
        <span className="settings-preview-label">Preview</span>
        {opt.kind === 'category' ? (
          <CategoryPill category={previewName} scope={opt.scope} colorOverride={colorPreview} />
        ) : (
          <LocationPill location={previewName} scope={opt.scope} colorOverride={colorPreview} />
        )}
        {colorPreview !== null && <span className="settings-custom-badge">Custom color</span>}
      </div>

      <div className="settings-name-row">
        <input
          type="text"
          value={draft}
          maxLength={120}
          aria-label="Option name"
          title="Edit name and click Rename (or press Enter)"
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
        <button
          type="button"
          className="btn btn-primary btn-small"
          disabled={busy || !dirty || !trimmed}
          onClick={() => onRename(opt, trimmed)}
          title="Rename option and update existing items"
        >
          {busy && dirty ? 'Saving...' : 'Rename'}
        </button>
        {dirty && (
          <button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => setDraft(opt.name)}>
            Cancel
          </button>
        )}
        <button type="button" className="btn btn-danger btn-small" disabled={busy} onClick={() => onDelete(opt)}>
          Remove
        </button>
      </div>

      <div className="settings-color-block">
        <span className="field-label">Pill color</span>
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
  onAdd: (scope: ScopeKey, kind: 'category' | 'location', name: string) => Promise<PillOption | null>
}) {
  const [selectedId, setSelectedId] = useState<number | null>(options[0]?.id ?? null)
  const [newName, setNewName] = useState('')

  useEffect(() => {
    if (options.length === 0) {
      if (selectedId !== null) setSelectedId(null)
      return
    }
    if (selectedId === null || !options.some((o) => o.id === selectedId)) {
      setSelectedId(options[0].id)
    }
  }, [options, selectedId])

  const selectedOpt = options.find((o) => o.id === selectedId) ?? null
  const selectId = `pick-${config.scope}-${config.kind}`

  const submitAdd = async () => {
    const name = newName.trim()
    if (!name || adding) return
    const created = await onAdd(config.scope, config.kind, name)
    if (created) {
      setNewName('')
      setSelectedId(created.id)
    }
  }

  return (
    <section className="panel settings-panel">
      <div className="settings-panel-head">
        <h3>
          <span className={`settings-dot ${config.dotClass}`} />
          {config.title}
        </h3>
        <span className="settings-count" title={`${options.length} options`}>{options.length}</span>
      </div>

      <div className="settings-pick-block">
        <label className="field-label" htmlFor={selectId}>{config.pickLabel}</label>
        {options.length > 0 ? (
          <select
            id={selectId}
            className="select settings-pick"
            value={selectedId ?? ''}
            onChange={(e) => setSelectedId(Number(e.target.value))}
          >
            {options.map((opt) => (
              <option key={opt.id} value={opt.id}>{opt.name}</option>
            ))}
          </select>
        ) : (
          <select id={selectId} className="select settings-pick" value="" disabled>
            <option value="">No options in this list</option>
          </select>
        )}
      </div>

      {selectedOpt ? (
        <OptionEditor
          key={selectedOpt.id}
          opt={selectedOpt}
          busy={busyId === selectedOpt.id}
          onSaveColor={onSaveColor}
          onRename={onRename}
          onDelete={onDelete}
        />
      ) : (
        <div className="settings-empty">This list is empty. Add a new {config.kindLabel} below.</div>
      )}

      <div className="settings-add-row">
        <input
          type="text"
          value={newName}
          maxLength={120}
          placeholder={config.placeholder}
          aria-label={`Add ${config.kindLabel} to ${config.title}`}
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

function GeneralPillEditor({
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
    <div className="settings-editor">
      <div className="settings-preview-row">
        <span className="settings-preview-label">Preview</span>
        <span className={item.className} style={pillStyleFromHex(preview)}>{item.sample}</span>
        {preview !== null && <span className="settings-custom-badge">Custom color</span>}
      </div>
      <div className="settings-color-block">
        <span className="field-label">Pill color</span>
        <ColorControls
          value={value}
          defaultHex={item.defaultHex}
          onPreview={setPreview}
          onSave={(color) => onSave(item.key, color)}
        />
      </div>
    </div>
  )
}

function GeneralColorsSection({
  pillColors,
  onSave,
}: {
  pillColors: Record<string, string | null>
  onSave: (key: string, color: string | null) => void
}) {
  const [selectedKey, setSelectedKey] = useState<string>(GENERAL_PILL_ITEMS[0].key)
  const selectedItem = GENERAL_PILL_ITEMS.find((i) => i.key === selectedKey) || GENERAL_PILL_ITEMS[0]
  const customCount = GENERAL_PILL_ITEMS.filter((i) => !!pillColors[i.key]).length

  return (
    <section className="panel settings-panel">
      <div className="settings-panel-head">
        <h3>
          <span className="settings-dot dot-other" />
          Other Pill Colors
        </h3>
        <span className="settings-count" title="Number of pill types with a custom color">{customCount} custom</span>
      </div>

      <div className="settings-pick-block">
        <label className="field-label" htmlFor="pick-general-pill">Choose a pill type</label>
        <select
          id="pick-general-pill"
          className="select settings-pick"
          value={selectedItem.key}
          onChange={(e) => setSelectedKey(e.target.value)}
        >
          {GENERAL_PILL_ITEMS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}{pillColors[item.key] ? ' (custom)' : ''}
            </option>
          ))}
        </select>
      </div>

      <GeneralPillEditor
        key={selectedItem.key}
        item={selectedItem}
        value={pillColors[selectedItem.key] ?? null}
        onSave={onSave}
      />

      <div className="settings-footnote">
        Covers Status, Autopay, Frequency, and Dashboard type pills. Click <strong>Default</strong> to restore original styling.
      </div>
    </section>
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
        const options = prev.options
          .map((o) => (o.id === opt.id ? res.option : o))
          .sort((a, b) => compareNames(a.name, b.name))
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

  const addOption = async (scope: ScopeKey, kind: 'category' | 'location', name: string): Promise<PillOption | null> => {
    const key = `${scope}:${kind}`
    setAddingKey(key)
    setError('')
    try {
      const created = await api.post<PillOption>('/api/settings/options', { scope, kind, name })
      setData((prev) => {
        if (!prev) return prev
        const options = [...prev.options, created].sort((a, b) => compareNames(a.name, b.name))
        return { ...prev, options }
      })
      await onMetaRefresh()
      setSuccess(`Added "${created.name}" to ${kind === 'category' ? 'categories' : 'locations'}.`)
      return created
    } catch (e: any) {
      setError(e.message || 'Failed to add option')
      return null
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
    if (!window.confirm('Reset all custom pill colors (categories, locations, and other pills) to their defaults? Names and items will not be changed.')) return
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
    (data?.options || [])
      .filter((o) => o.scope === scope && o.kind === kind)
      .sort((a, b) => compareNames(a.name, b.name))

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Settings</h2>
          <p>
            Back up or restore the whole app, or pick a category, location, or pill type from a list below to rename, remove, or recolor it.
            Renaming updates existing items; removing only removes from dropdowns.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={resetting || loading}
            onClick={() => void resetAllColors()}
            title="Reset all custom pill colors back to their defaults"
          >
            {resetting ? 'Resetting...' : 'Reset All Colors'}
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {success && <div className="success-banner">{success}</div>}

      <BackupRestoreSection />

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
          <GeneralColorsSection
            pillColors={data?.pill_colors || {}}
            onSave={saveGeneralColor}
          />
        </div>
      )}
    </div>
  )
}
