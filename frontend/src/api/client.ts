const JSON_HEADERS = { 'Content-Type': 'application/json' }

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      const data = await res.json()
      if (data?.detail) msg = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) return res.json() as Promise<T>
  return (await res.text()) as unknown as T
}

export const api = {
  get: <T>(url: string) => fetch(url).then((r) => handle<T>(r)),
  post: <T>(url: string, body?: unknown) =>
    fetch(url, { method: 'POST', headers: JSON_HEADERS, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => handle<T>(r)),
  put: <T>(url: string, body?: unknown) =>
    fetch(url, { method: 'PUT', headers: JSON_HEADERS, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => handle<T>(r)),
  del: <T>(url: string) => fetch(url, { method: 'DELETE' }).then((r) => handle<T>(r)),
  upload: async <T>(url: string, file: File, kind: 'photo' | 'attachment') => {
    const fd = new FormData()
    fd.append('kind', kind)
    fd.append('file', file)
    const res = await fetch(url, { method: 'POST', body: fd })
    return handle<T>(res)
  },
  downloadUrl: (attachmentId: number, download = false) => `/api/attachments/${attachmentId}${download ? '?download=1' : ''}`,
  importCsv: <T>(entity: 'home-assets' | 'tech-assets' | 'bills', file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return fetch(`/api/${entity}/import`, { method: 'POST', body: fd }).then((r) => handle<T>(r))
  },
  restoreBackup: <T>(file: File, confirmText: string) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('confirm', confirmText)
    return fetch('/api/backup/restore', { method: 'POST', body: fd }).then((r) => handle<T>(r))
  },
  exportUrl: (entity: 'home-assets' | 'tech-assets' | 'bills', params: Record<string, string>) => {
    const qs = new URLSearchParams(params)
    return `/api/${entity}/export?${qs.toString()}`
  }
}
