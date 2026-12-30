import { hueForCategory, pillStyleFromHex } from '../pillColors'
import { usePillColors } from '../pillContext'
import type { ScopeKey } from '../types'

type Props = {
  category?: string | null
  scope?: ScopeKey
  colorOverride?: string | null
}

export default function CategoryPill({ category, scope, colorOverride }: Props) {
  const { categoryColors } = usePillColors()
  if (!category || !String(category).trim()) return <span className="muted">-</span>

  let custom: string | null | undefined = colorOverride
  if (custom === undefined) {
    if (scope) {
      custom = categoryColors?.[scope]?.[category]
    } else {
      custom =
        categoryColors?.home_assets?.[category] ??
        categoryColors?.tech_assets?.[category] ??
        categoryColors?.bills?.[category]
    }
  }

  if (custom) {
    return <span className="category-pill" style={pillStyleFromHex(custom)}>{category}</span>
  }

  const h = hueForCategory(category)
  return (
    <span
      className="category-pill"
      style={{
        background: `hsl(${h} 78% 94%)`,
        color: `hsl(${h} 65% 28%)`,
        borderColor: `hsl(${h} 55% 82%)`,
      }}
    >
      {category}
    </span>
  )
}
