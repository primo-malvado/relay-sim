// The Clock components' timers: each clock toggles every interval while the simulation runs, keeping
// to its own schedule even when the page is late.
import { CircuitComponent } from './circuit';

export interface ClockHooks {
  /** Whether the clock still belongs to the running simulation; it stops when not. */
  live: (item: CircuitComponent) => boolean;
  /** Before a pulse: run the relay steps due before it. */
  beforePulse: () => void;
  /** After a pulse: recompute and draw. */
  afterPulse: () => void;
}

export class ClockTimers {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly hooks: ClockHooks) {}

  start(item: CircuitComponent): void {
    if (item.type !== 'clock' || this.timers.has(item.id)) return;
    const intervalMs = item.intervalMs ?? 1000;
    let nextToggleAt = performance.now() + intervalMs;
    const scheduleToggle = (): void => {
      if (!this.hooks.live(item)) {
        this.stop(item.id);
        return;
      }
      // relay steps due before this pulse happen first, even when the page is running late
      this.hooks.beforePulse();
      item.on = !item.on;
      this.hooks.afterPulse();
      const now = performance.now();
      nextToggleAt += intervalMs;
      if (nextToggleAt <= now) nextToggleAt = now + intervalMs;
      const timer = setTimeout(scheduleToggle, Math.max(0, nextToggleAt - now));
      this.timers.set(item.id, timer);
    };
    const timer = setTimeout(scheduleToggle, intervalMs);
    this.timers.set(item.id, timer);
  }

  stop(id: string): void {
    const timer = this.timers.get(id);
    if (!timer) return;
    clearTimeout(timer);
    this.timers.delete(id);
  }

  stopAll(): void {
    for (const id of this.timers.keys()) this.stop(id);
  }
}
