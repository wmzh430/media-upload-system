import React, { useMemo, useState } from 'react'
import { UploadManager, UploadItem, UploadState } from '../upload/UploadManager'
import { validateFiles } from '../upload/validation'
import { loadHistory, saveHistory, UploadHistory } from '../upload/history'

export function App() {
  const [items, setItems] = useState<UploadItem[]>([])
  const [history, setHistory] = useState<UploadHistory[]>(() => loadHistory())

  const manager = useMemo(() => new UploadManager({
    apiBase: '/api',
    maxParallel: 3,
    onUpdate: (next) => setItems([...next]),
    onCompleted: (entry) => {
      const next = [entry, ...history].slice(0, 50)
      setHistory(next)
      saveHistory(next)
    }
  }), [history])

  const onPick = (files: FileList | null) => {
    if (!files) return
    const arr = Array.from(files)
    const v = validateFiles(arr)
    if (!v.ok) return alert(v.error)
    manager.addFiles(arr)
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    onPick(e.dataTransfer.files)
  }

  return (
    <div style={{ maxWidth: 980, margin: '20px auto', padding: 12, fontFamily: 'system-ui' }}>
      <h2>Media Upload (Web)</h2>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        style={{ border: '2px dashed #888', borderRadius: 12, padding: 16, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>Drag & drop (images/videos)</div>
          <div style={{ color: '#555' }}>or select 1–10 files</div>
        </div>
        <input type="file" multiple accept="image/*,video/*" onChange={(e) => onPick(e.target.files)} />
      </div>

      <h3 style={{ marginTop: 16 }}>Uploads</h3>
      {items.length === 0 && <div style={{ color: '#666' }}>No uploads yet.</div>}

      {items.map(it => (
        <div key={it.localId} style={{ border: '1px solid #ddd', borderRadius: 12, padding: 12, marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {it.previewUrl && <img src={it.previewUrl} style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover' }} />}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700 }}>{it.file.name}</div>
              <div style={{ color: '#666', fontSize: 13 }}>{Math.round(it.file.size/1024)} KB • {it.file.type || 'unknown'}</div>
              <progress value={it.progress} max={1} style={{ width: '100%', marginTop: 8 }} />
              <div style={{ fontSize: 12, color: '#444' }}>
                {Math.round(it.progress*100)}% • {it.state}{it.error ? ` • ${it.error}` : ''}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {it.state === UploadState.IDLE && <button onClick={() => manager.start(it.localId)}>Start</button>}
              {it.state === UploadState.UPLOADING && <button onClick={() => manager.pause(it.localId)}>Pause</button>}
              {it.state === UploadState.PAUSED && <button onClick={() => manager.resume(it.localId)}>Resume</button>}
              {(it.state === UploadState.UPLOADING || it.state === UploadState.PAUSED) && (
                <button onClick={() => manager.cancel(it.localId)}>Cancel</button>
              )}
            </div>
          </div>
        </div>
      ))}

      <h3 style={{ marginTop: 16 }}>Upload history</h3>
      {history.length === 0 && <div style={{ color: '#666' }}>No completed uploads yet.</div>}
      {history.map(h => (
        <div key={h.fileId} style={{ padding: 8, borderBottom: '1px solid #eee' }}>
          <div style={{ fontWeight: 700 }}>{h.fileName}</div>
          <div style={{ fontSize: 12, color: '#666' }}>{h.md5} • {h.size} bytes • {new Date(h.completedAt).toLocaleString()}</div>
        </div>
      ))}
    </div>
  )
}
