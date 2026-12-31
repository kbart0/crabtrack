export type Attachment = {
  id: number
  owner_type: 'home_asset' | 'tech_asset'
  owner_id: number
  kind: 'photo' | 'attachment'
  original_name: string
  content_type?: string | null
  size_bytes: number
  uploaded_at: string
}

export type HistoryEntry = {
  id: number
  entity_type: string
  entity_id: number
  action: string
  changed_at: string
  changes: { field: string; old: any; new: any }[]
}

export type HomeAsset = {
  id?: number
  name: string
  category: string
  location: string
  make?: string | null
  model?: string | null
  style?: string | null
  serial_number?: string | null
  purchased_from?: string | null
  purchase_price?: number | null
  purchase_date?: string | null
  lifetime_warranty: boolean
  warranty_expires?: string | null
  warranty_details?: string | null
  url?: string | null
  notes?: string | null
  archived: boolean
  created_at?: string
  updated_at?: string
  attachments?: Attachment[]
}

export type TechAsset = {
  id?: number
  hostname: string
  category: string
  location: string
  make?: string | null
  model?: string | null
  serial_number?: string | null
  ip_address?: string | null
  internal_dns?: string | null
  tailscale_ip?: string | null
  tailscale_dns?: string | null
  mac_address?: string | null
  os?: string | null
  cpu?: string | null
  ram?: string | null
  disk?: string | null
  notes?: string | null
  archived: boolean
  created_at?: string
  updated_at?: string
  attachments?: Attachment[]
}

export type Bill = {
  id?: number
  name: string
  category: string
  amount: number
  due_day?: number | null
  renewal_date?: string | null
  frequency: string
  autopay: boolean
  notes?: string | null
  archived: boolean
  created_at?: string
  updated_at?: string
}

export type ImportRowError = {
  row: number
  reason: string
}

export type ImportResult = {
  imported: number
  skipped: number
  errors: ImportRowError[]
}

export type ScopeKey = 'home_assets' | 'tech_assets' | 'bills'

export type MetaOptions = {
  home_assets: { category: string[]; location: string[] }
  tech_assets: { category: string[]; location: string[] }
  bills: { category: string[]; frequency: string[] }
  category_colors?: Partial<Record<ScopeKey, Record<string, string>>>
  location_colors?: Partial<Record<ScopeKey, Record<string, string>>>
  pill_colors?: Record<string, string | null>
}

export type PillOption = {
  id: number
  scope: ScopeKey
  kind: 'category' | 'location'
  name: string
  color?: string | null
}

export type SettingsData = {
  options: PillOption[]
  pill_colors: Record<string, string | null>
}

export type BackupStatusInfo = {
  pre_restore: {
    exists: boolean
    size_bytes: number
    modified_at: string | null
  }
}

export type BackupRestoreResult = {
  ok: boolean
  restored: Record<string, number>
  warnings: string[]
  pre_restore_saved: boolean
  backup_created_at?: string | null
  backup_app_version?: string | null
}
