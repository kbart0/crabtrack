// Stable hue per known category option; custom values get a deterministic hue from their name.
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

function hueFor(category: string): number {
  if (knownHues[category] !== undefined) return knownHues[category]
  const key = category.trim().toLowerCase()
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360
  return h
}

export default function CategoryPill({ category }: { category?: string | null }) {
  if (!category || !String(category).trim()) return <span className="muted">-</span>
  const h = hueFor(category)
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
