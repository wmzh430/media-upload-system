export type ValidationResult = { ok: true } | { ok: false; error: string }

const MAX_FILES = 10
const MAX_SIZE_BYTES = 500 * 1024 * 1024

export function validateFiles(files: File[]): ValidationResult {
  if (files.length < 1) return { ok: false, error: 'Select at least 1 file.' }
  if (files.length > MAX_FILES) return { ok: false, error: 'You can upload up to 10 files.' }

  for (const f of files) {
    const t = f.type || ''
    if (!(t.startsWith('image/') || t.startsWith('video/'))) return { ok: false, error: `Invalid type: ${f.name}` }
    if (f.size <= 0) return { ok: false, error: `Empty file: ${f.name}` }
    if (f.size > MAX_SIZE_BYTES) return { ok: false, error: `File too large: ${f.name}` }
  }
  return { ok: true }
}
