/** Failure boundaries only; no timers, I/O, DOM or per-input work. */
export class SaveRetryPolicy {
  private failures = 0;

  fail(): boolean {
    this.failures = Math.min(16, this.failures + 1);
    return this.failures === 1;
  }

  reset(): void { this.failures = 0; }

  get delayMs(): number {
    return this.failures ? Math.min(60000, 1000 * 2 ** (this.failures - 1)) : 500;
  }
}
