import { validateFiles } from '../src/upload/validation'

function fakeFile(type: string, size = 1024) {
  const blob = new Blob([new Uint8Array(size)], { type })
  return new File([blob], 'x.bin', { type })
}

test('validates count 1..10', () => {
  expect(validateFiles([]).ok).toBe(false)
  expect(validateFiles(Array.from({ length: 11 }, () => fakeFile('image/png'))).ok).toBe(false)
  expect(validateFiles([fakeFile('image/png')]).ok).toBe(true)
})

test('rejects non image/video', () => {
  const res = validateFiles([fakeFile('application/pdf')])
  expect(res.ok).toBe(false)
})
