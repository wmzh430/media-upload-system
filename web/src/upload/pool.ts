export class PromisePool {
  private running = 0
  private queue: Array<() => Promise<void>> = []

  constructor(private max: number) {}

  run(task: () => Promise<void>) {
    return new Promise<void>((resolve, reject) => {
      const wrapped = async () => {
        this.running++
        try {
          await task()
          resolve()
        } catch (e) {
          reject(e)
        } finally {
          this.running--
          this.next()
        }
      }
      this.queue.push(wrapped)
      this.next()
    })
  }

  private next() {
    while (this.running < this.max && this.queue.length > 0) {
      const fn = this.queue.shift()!
      void fn()
    }
  }
}
