import axios, { AxiosInstance } from 'axios'
import { PromisePool } from './pool'
import { withRetries } from './retry'
import type { UploadHistory } from './history'

export enum UploadState {
  IDLE = 'IDLE',
  INIT = 'INIT',
  UPLOADING = 'UPLOADING',
  PAUSED = 'PAUSED',
  FINALIZING = 'FINALIZING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELED = 'CANCELED',
}

export type UploadItem = {
  localId: string
  file: File
  previewUrl?: string
  state: UploadState
  progress: number
  error?: string
  uploadId?: string
  totalChunks?: number
  uploadedChunks: Set<number>
  abort?: AbortController
}

type Cfg = {
  apiBase: string
  maxParallel: number
  chunkSize?: number
  onUpdate: (items: UploadItem[]) => void
  onCompleted: (entry: UploadHistory) => void
}

const DEFAULT_CHUNK = 1024 * 1024

export class UploadManager {
  private items: UploadItem[] = []
  private api: AxiosInstance
  private pool: PromisePool
  private chunkSize: number

  constructor(private cfg: Cfg) {
    this.api = axios.create({ baseURL: cfg.apiBase })
    this.pool = new PromisePool(cfg.maxParallel)
    this.chunkSize = cfg.chunkSize ?? DEFAULT_CHUNK
  }

  addFiles(files: File[]) {
    for (const file of files) {
      const localId = crypto.randomUUID()
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined
      this.items.push({ localId, file, previewUrl, state: UploadState.IDLE, progress: 0, uploadedChunks: new Set() })
    }
    this.cfg.onUpdate(this.items)
  }

  start(localId: string) {
    const it = this.get(localId)
    if (!it || it.state !== UploadState.IDLE) return
    void this.runUpload(it)
  }

  pause(localId: string) {
    const it = this.get(localId)
    if (!it || it.state !== UploadState.UPLOADING) return
    it.abort?.abort()
    it.state = UploadState.PAUSED
    this.cfg.onUpdate(this.items)
  }

  resume(localId: string) {
    const it = this.get(localId)
    if (!it || it.state !== UploadState.PAUSED) return
    void this.runUpload(it)
  }

  cancel(localId: string) {
    const it = this.get(localId)
    if (!it) return
    it.abort?.abort()
    it.state = UploadState.CANCELED
    it.error = undefined
    this.cfg.onUpdate(this.items)
  }

  private async runUpload(it: UploadItem) {
    try {
      it.state = UploadState.INIT
      it.error = undefined
      this.cfg.onUpdate(this.items)

      const init = await this.api.post('/uploads/init', {
        fileName: it.file.name,
        size: it.file.size,
        mimeType: it.file.type,
      })
      it.uploadId = init.data.uploadId
      this.chunkSize = init.data.chunkSize ?? this.chunkSize

      const status = await this.api.get(`/uploads/${it.uploadId}/status`)
      const received: number[] = status.data.receivedChunks ?? []
      it.totalChunks = status.data.totalChunks ?? Math.ceil(it.file.size / this.chunkSize)
      it.uploadedChunks = new Set(received)

      it.state = UploadState.UPLOADING
      it.abort = new AbortController()
      this.cfg.onUpdate(this.items)

      const total = it.totalChunks!
      const tasks: Promise<void>[] = []

      for (let i = 0; i < total; i++) {
        if (it.state === UploadState.CANCELED) return
        if (it.uploadedChunks.has(i)) {
          this.updateProgress(it)
          continue
        }
        const idx = i
        tasks.push(this.pool.run(async () => {
          if (it.state !== UploadState.UPLOADING) return
          const chunk = it.file.slice(idx * this.chunkSize, Math.min((idx + 1) * this.chunkSize, it.file.size))
          await withRetries(async () => {
            await this.api.post(`/uploads/${it.uploadId}/chunk`, chunk, {
              signal: it.abort?.signal,
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Chunk-Index': String(idx),
                'X-Total-Chunks': String(total),
                'X-File-Name': it.file.name,
              },
            })
          }, 3, 500)
          it.uploadedChunks.add(idx)
          this.updateProgress(it)
        }))
      }

      await Promise.all(tasks)
      if (it.state === UploadState.PAUSED || it.state === UploadState.CANCELED) return

      it.state = UploadState.FINALIZING
      this.cfg.onUpdate(this.items)

      const fin = await this.api.post(`/uploads/${it.uploadId}/finalize`)
      it.state = UploadState.COMPLETED
      it.progress = 1
      this.cfg.onUpdate(this.items)

      this.cfg.onCompleted({
        fileId: fin.data.fileId,
        fileName: it.file.name,
        size: fin.data.size,
        md5: fin.data.md5,
        completedAt: Date.now(),
      })
    } catch (e: any) {
      if (it.state === UploadState.PAUSED || it.state === UploadState.CANCELED) return
      it.state = UploadState.FAILED
      it.error = e?.message ?? 'Upload failed'
      this.cfg.onUpdate(this.items)
    }
  }

  private updateProgress(it: UploadItem) {
    const total = it.totalChunks ?? 1
    it.progress = Math.min(1, it.uploadedChunks.size / total)
    this.cfg.onUpdate(this.items)
  }

  private get(localId: string) {
    return this.items.find(i => i.localId === localId)
  }
}
