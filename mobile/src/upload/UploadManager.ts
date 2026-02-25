import axios, { AxiosInstance } from 'axios'
import type { ImagePickerAsset } from 'expo-image-picker'
import * as FileSystem from 'expo-file-system'
import { PromisePool } from './pool'
import { withRetries } from './retry'
import { loadState, saveState } from './storage'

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
  uri: string
  name: string
  mimeType: string
  size: number
  previewUri?: string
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
}

const DEFAULT_CHUNK = 1024 * 1024

export class UploadManager {
  private items: UploadItem[] = []
  private api: AxiosInstance
  private pool: PromisePool
  private chunkSize: number
  private persisted: Record<string, any> = {}

  constructor(private cfg: Cfg) {
    this.api = axios.create({ baseURL: cfg.apiBase })
    this.pool = new PromisePool(cfg.maxParallel)
    this.chunkSize = cfg.chunkSize ?? DEFAULT_CHUNK
    void this.load()
  }

  private async load() {
    this.persisted = await loadState()
  }

  addAssets(assets: ImagePickerAsset[]) {
    for (const a of assets) {
      const localId = crypto.randomUUID()
      const name = a.fileName ?? `upload_${localId}`
      const mimeType = a.mimeType ?? 'application/octet-stream'
      const size = a.fileSize ?? 0
      this.items.push({
        localId,
        uri: a.uri,
        name,
        mimeType,
        size,
        previewUri: mimeType.startsWith('image/') ? a.uri : undefined,
        state: UploadState.IDLE,
        progress: 0,
        uploadedChunks: new Set(),
      })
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
    void this.persist(it)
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
    delete this.persisted[it.localId]
    void saveState(this.persisted)
  }

  private async runUpload(it: UploadItem) {
    try {
      it.state = UploadState.INIT
      it.error = undefined
      this.cfg.onUpdate(this.items)

      const init = await this.api.post('/uploads/init', { fileName: it.name, size: it.size, mimeType: it.mimeType })
      it.uploadId = init.data.uploadId
      this.chunkSize = init.data.chunkSize ?? this.chunkSize

      const status = await this.api.get(`/uploads/${it.uploadId}/status`)
      const received: number[] = status.data.receivedChunks ?? []
      it.totalChunks = status.data.totalChunks ?? Math.ceil(it.size / this.chunkSize)
      it.uploadedChunks = new Set(received)

      it.state = UploadState.UPLOADING
      it.abort = new AbortController()
      this.cfg.onUpdate(this.items)

      const total = it.totalChunks!
      const tasks: Promise<void>[] = []

      for (let i = 0; i < total; i++) {
        if (it.state === UploadState.CANCELED) return
        if (it.uploadedChunks.has(i)) { this.updateProgress(it); continue }
        const idx = i
        tasks.push(this.pool.run(async () => {
          if (it.state !== UploadState.UPLOADING) return
          const start = idx * this.chunkSize
          const end = Math.min((idx + 1) * this.chunkSize, it.size)
          const length = end - start

          const b64 = await FileSystem.readAsStringAsync(it.uri, {
            encoding: FileSystem.EncodingType.Base64,
            position: start,
            length,
          })
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))

          await withRetries(async () => {
            await this.api.post(`/uploads/${it.uploadId}/chunk`, bytes, {
              signal: it.abort?.signal,
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Chunk-Index': String(idx),
                'X-Total-Chunks': String(total),
                'X-File-Name': it.name,
              },
            })
          }, 3, 500)

          it.uploadedChunks.add(idx)
          await this.persist(it)
          this.updateProgress(it)
        }))
      }

      await Promise.all(tasks)
      if (it.state === UploadState.PAUSED || it.state === UploadState.CANCELED) return

      it.state = UploadState.FINALIZING
      this.cfg.onUpdate(this.items)

      await this.api.post(`/uploads/${it.uploadId}/finalize`)
      it.state = UploadState.COMPLETED
      it.progress = 1
      this.cfg.onUpdate(this.items)

      delete this.persisted[it.localId]
      await saveState(this.persisted)
    } catch (e: any) {
      if (it.state === UploadState.PAUSED || it.state === UploadState.CANCELED) return
      it.state = UploadState.FAILED
      it.error = e?.message ?? 'Upload failed'
      this.cfg.onUpdate(this.items)
      await this.persist(it)
    }
  }

  private updateProgress(it: UploadItem) {
    const total = it.totalChunks ?? 1
    it.progress = Math.min(1, it.uploadedChunks.size / total)
    this.cfg.onUpdate(this.items)
  }

  private async persist(it: UploadItem) {
    this.persisted[it.localId] = {
      uploadId: it.uploadId,
      uploadedChunks: Array.from(it.uploadedChunks),
      totalChunks: it.totalChunks,
      name: it.name,
      size: it.size,
      mimeType: it.mimeType,
      uri: it.uri,
      state: it.state,
    }
    await saveState(this.persisted)
  }

  private get(localId: string) {
    return this.items.find(i => i.localId === localId)
  }
}
