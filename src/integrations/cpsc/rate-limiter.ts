export type Clock = { now(): number; sleep(ms: number): Promise<void> };

/** CPSC support ticket #26404: at most 5 requests per second per customer. */
export const CPSC_MAX_REQUESTS_PER_SECOND = 5;

export class SlidingWindowRateLimiter {
  private readonly sent: number[] = [];

  constructor(
    private readonly clock: Clock,
    private readonly limit = CPSC_MAX_REQUESTS_PER_SECOND,
    private readonly windowMs = 1000,
  ) {}

  async acquire(): Promise<void> {
    for (;;) {
      const now = this.clock.now();
      while (this.sent.length > 0 && now - (this.sent[0] ?? 0) >= this.windowMs) this.sent.shift();
      if (this.sent.length < this.limit) {
        this.sent.push(now);
        return;
      }
      await this.clock.sleep(this.windowMs - (now - (this.sent[0] ?? now)));
    }
  }
}
