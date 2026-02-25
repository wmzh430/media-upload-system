import { withRetries } from '../src/upload/retry'

test('withRetries retries', async () => {
  let attempts = 0
  await expect(withRetries(async () => {
    attempts++
    if (attempts < 3) throw new Error('fail')
    return 'ok'
  }, 3, 1)).resolves.toBe('ok')
})
