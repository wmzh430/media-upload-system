import { PromisePool } from '../src/upload/pool'
import { withRetries } from '../src/upload/retry'

test('pool limits concurrency', async () => {
  const pool = new PromisePool(3)
  let running = 0
  let maxRunning = 0
  const tasks = Array.from({ length: 12 }, () => pool.run(async () => {
    running++
    maxRunning = Math.max(maxRunning, running)
    await new Promise(r => setTimeout(r, 10))
    running--
  }))
  await Promise.all(tasks)
  expect(maxRunning).toBeLessThanOrEqual(3)
})

test('withRetries retries', async () => {
  let tries = 0
  await expect(withRetries(async () => {
    tries++
    if (tries < 2) throw new Error('fail')
    return 'ok'
  }, 3, 1)).resolves.toBe('ok')
})
