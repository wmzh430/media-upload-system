import { PromisePool } from '../src/upload/pool'

test('PromisePool limits concurrency', async () => {
  const pool = new PromisePool(3)
  let running = 0
  let maxRunning = 0

  const tasks = Array.from({ length: 10 }, () =>
    pool.run(async () => {
      running++
      maxRunning = Math.max(maxRunning, running)
      await new Promise(r => setTimeout(r, 10))
      running--
    })
  )
  await Promise.all(tasks)
  expect(maxRunning).toBeLessThanOrEqual(3)
})
