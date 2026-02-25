export type UploadHistory = {
  fileId: string
  fileName: string
  size: number
  md5: string
  completedAt: number
}

const KEY = 'media_upload_history_v1'

export function loadHistory(): UploadHistory[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveHistory(items: UploadHistory[]) {
  localStorage.setItem(KEY, JSON.stringify(items))
}
