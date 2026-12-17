/**
 * Sliding-window limit on failed sign-ins (old `core/rate_limit.py`).
 * Counted per account and per device + account; in-process, since one host PC serves the office.
 *
 * Per account stops a spread-out guess at one mailbox; per device + account stops one device
 * hammering it.
 */

export class LoginRateLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly maxFailures: number,
    private readonly windowMs: number,
  ) {}

  private keys(clientIp: string | null, email: string): string[] {
    const account = email.trim().toLowerCase();
    return [`email:${account}`, `ip:${clientIp ?? "?"}|${account}`];
  }

  private recent(key: string, now: number): number[] {
    const kept = (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (kept.length > 0) this.failures.set(key, kept);
    else this.failures.delete(key);
    return kept;
  }

  /** Seconds to wait before another attempt, or 0 when allowed. */
  retryAfterSeconds(clientIp: string | null, email: string, now: number): number {
    let wait = 0;
    for (const key of this.keys(clientIp, email)) {
      const recent = this.recent(key, now);
      if (recent.length >= this.maxFailures) {
        wait = Math.max(wait, Math.ceil((this.windowMs - (now - recent[0]!)) / 1000));
      }
    }
    return wait;
  }

  recordFailure(clientIp: string | null, email: string, now: number): void {
    for (const key of this.keys(clientIp, email)) {
      this.failures.set(key, [...this.recent(key, now), now]);
    }
  }

  reset(clientIp: string | null, email: string): void {
    for (const key of this.keys(clientIp, email)) this.failures.delete(key);
  }
}
