export async function withRetries<T>(fn: () => Promise<T>, maxRetries = 3, baseDelayMs = 500): Promise<T> {
  let attempt = 0
  while (true) {
    try {
      return await fn()
    } catch (err) {
      attempt++
      if (attempt > maxRetries) throw err
      const delay = Math.pow(2, attempt) * baseDelayMs
      await new Promise(r => setTimeout(r, delay))
    }
  }
}
