import { createContext, useContext } from 'react'
import type { MetaOptions } from './types'

export type PillColorConfig = {
  categoryColors: NonNullable<MetaOptions['category_colors']>
  locationColors: NonNullable<MetaOptions['location_colors']>
  pillColors: Record<string, string | null>
}

export const PillColorsContext = createContext<PillColorConfig>({
  categoryColors: {},
  locationColors: {},
  pillColors: {},
})

export function usePillColors(): PillColorConfig {
  return useContext(PillColorsContext)
}
