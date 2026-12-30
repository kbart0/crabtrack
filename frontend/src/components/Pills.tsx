import { pillStyleFromHex } from '../pillColors'
import { usePillColors } from '../pillContext'
import type { ScopeKey } from '../types'

export function LocationPill({
  location,
  scope,
  colorOverride,
}: {
  location?: string | null
  scope?: ScopeKey
  colorOverride?: string | null
}) {
  const { locationColors } = usePillColors()
  if (!location || !String(location).trim()) return <span className="muted">-</span>
  const custom = colorOverride !== undefined ? colorOverride : (scope ? locationColors?.[scope]?.[location] : undefined)
  return (
    <span className="pill-location" style={pillStyleFromHex(custom)}>
      {location}
    </span>
  )
}

export function StatusPill({ archived }: { archived: boolean }) {
  const { pillColors } = usePillColors()
  const custom = archived ? pillColors.status_archived : pillColors.status_active
  return (
    <span className="pill-rect" style={pillStyleFromHex(custom)}>
      {archived ? 'Archived' : 'Active'}
    </span>
  )
}

export function FrequencyPill({ frequency }: { frequency?: string | null }) {
  const { pillColors } = usePillColors()
  if (!frequency || !String(frequency).trim()) return <span className="muted">-</span>
  return (
    <span className="pill-rect" style={pillStyleFromHex(pillColors.frequency)}>
      {frequency}
    </span>
  )
}

export function AutopayPill({ autopay }: { autopay: boolean }) {
  const { pillColors } = usePillColors()
  const custom = autopay ? pillColors.autopay_yes : pillColors.autopay_no
  return (
    <span className="pill-rect pill-rect-green" style={pillStyleFromHex(custom)}>
      {autopay ? 'Yes' : 'No'}
    </span>
  )
}

export function TypePill({ kind, label }: { kind: 'home' | 'tech' | 'bills'; label: string }) {
  const { pillColors } = usePillColors()
  const custom = pillColors[`type_${kind}`]
  return (
    <span className={`pill pill-${kind}`} style={pillStyleFromHex(custom)}>
      {label}
    </span>
  )
}
