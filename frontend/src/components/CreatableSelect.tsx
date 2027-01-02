import React from 'react'

type Props = {
  label: string
  value: string
  options: string[]
  onChange: (v: string) => void
  disabled?: boolean
  required?: boolean
  placeholder?: string
  hideLabel?: boolean
}

export default function CreatableSelect({ label, value, options, onChange, disabled, required, placeholder, hideLabel = false }: Props) {
  const [adding, setAdding] = React.useState(false)
  const [custom, setCustom] = React.useState('')
  const allOptions = React.useMemo(() => {
    const set = new Set(options)
    if (value && !set.has(value)) set.add(value)
    return Array.from(set)
  }, [options, value])

  return (
    <label className="field">
      {!hideLabel && <span className="field-label">{label}{required ? ' *' : ''}</span>}
      <div className="creatable-select">
        <select className="field-select"
          disabled={!!disabled}
          value={adding ? '__custom__' : (value || '')}
          onChange={(e) => {
            if (e.target.value === '__custom__') {
              setAdding(true)
            } else {
              setAdding(false)
              onChange(e.target.value)
            }
          }}
        >
          <option value="">{placeholder || 'Select...'}</option>
          {allOptions.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value="__custom__">+ Custom value...</option>
        </select>
        {adding && !disabled && (
          <div className="custom-row">
            <input
              type="text"
              value={custom}
              placeholder={`Custom ${label.toLowerCase()}`}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const v = custom.trim()
                  if (v) { onChange(v); setCustom(''); setAdding(false) }
                }
              }}
            />
            <button type="button" className="btn btn-secondary btn-small" onClick={() => {
              const v = custom.trim()
              if (v) { onChange(v); setCustom(''); setAdding(false) }
            }}>Use</button>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => { setAdding(false); setCustom('') }}>Cancel</button>
          </div>
        )}
      </div>
    </label>
  )
}
