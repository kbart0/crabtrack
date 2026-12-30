import type { CSSProperties } from 'react'

// Default hues for built-in category names (matches pre-1.5 palette).
const knownHues: Record<string, number> = {
  // Home Assets
  Appliance: 195,
  Electronic: 265,
  Furniture: 30,
  Other: 215,
  Tool: 45,
  // Tech Assets
  Computer: 220,
  IOT: 300,
  Network: 175,
  Portable: 330,
  Server: 250,
  Virtual: 285,
  // Bills
  Dev: 260,
  Home: 25,
  Insurance: 150,
  Media: 310,
  Payment: 165,
  Shopping: 340,
  Software: 205,
  Utility: 55,
  Work: 185,
}

export function hueForCategory(category: string): number {
  if (knownHues[category] !== undefined) return knownHues[category]
  const key = category.trim().toLowerCase()
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360
  return h
}

export function defaultCategoryHex(category: string): string {
  return hslToHex(hueForCategory(category), 65, 38)
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim())
  if (!m) return null
  const num = parseInt(m[1], 16)
  const r = ((num >> 16) & 255) / 255
  const g = ((num >> 8) & 255) / 255
  const b = (num & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0)
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) }
}

export function hslToHex(h: number, s: number, l: number): string {
  const sn = Math.max(0, Math.min(100, s)) / 100
  const ln = Math.max(0, Math.min(100, l)) / 100
  const hue = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * ln - 1)) * sn
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = ln - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) { r = c; g = x }
  else if (hue < 120) { r = x; g = c }
  else if (hue < 180) { g = c; b = x }
  else if (hue < 240) { g = x; b = c }
  else if (hue < 300) { r = x; b = c }
  else { r = c; b = x }
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

// Derive a readable pastel-background pill style from any chosen hex color.
export function pillStyleFromHex(hex?: string | null): CSSProperties | undefined {
  if (!hex) return undefined
  const hsl = hexToHsl(hex)
  if (!hsl) return undefined
  if (hsl.s < 22) {
    const s = Math.max(hsl.s, 6)
    return {
      background: `hsl(${hsl.h} ${s}% 94%)`,
      color: `hsl(${hsl.h} ${s}% 26%)`,
      borderColor: `hsl(${hsl.h} ${s}% 80%)`,
    }
  }
  const bgS = Math.min(Math.max(hsl.s, 55), 85)
  const fgS = Math.min(Math.max(hsl.s, 45), 72)
  const bdS = Math.min(Math.max(hsl.s, 40), 68)
  return {
    background: `hsl(${hsl.h} ${bgS}% 94%)`,
    color: `hsl(${hsl.h} ${fgS}% 28%)`,
    borderColor: `hsl(${hsl.h} ${bdS}% 80%)`,
  }
}

export const PRESET_COLORS: { hex: string; label: string }[] = [
  { hex: '#ef4444', label: 'Red' },
  { hex: '#f97316', label: 'Orange' },
  { hex: '#eab308', label: 'Amber' },
  { hex: '#84cc16', label: 'Lime' },
  { hex: '#22c55e', label: 'Green' },
  { hex: '#14b8a6', label: 'Teal' },
  { hex: '#06b6d4', label: 'Cyan' },
  { hex: '#3b82f6', label: 'Blue' },
  { hex: '#6366f1', label: 'Indigo' },
  { hex: '#8b5cf6', label: 'Violet' },
  { hex: '#d946ef', label: 'Fuchsia' },
  { hex: '#ec4899', label: 'Pink' },
  { hex: '#64748b', label: 'Slate' },
]
