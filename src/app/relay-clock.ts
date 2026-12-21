// Relay timing. Relay time is simulated apart from drawing. The relays switch in the order and at the
// instants given by their delays: when the page is late (a redraw of a large circuit takes longer than
// a relay), the steps that are due run one after another, each from the instant the previous one
// simulated, and the page is drawn once at the end instead of after every step.
import { RELAY_ACTUATION_MS, RELAY_RELEASE_MS, RELAY_STEP_BUDGET_MS, RelayTransition } from './circuit';

export interface RelayClockHooks {
  /** The Delay selector's multiplier. */
  multiplier: () => number;
  /** A relay reached its target: set it and play the click. */
  switchRelay: (id: string, target: boolean) => void;
  /** Recompute the circuit after a step; transitions it schedules start at the step's instant. */
  recalculate: () => void;
  /** At least one step ran: the page needs drawing. */
  redraw: () => void;
}

export class RelayClock {
  readonly transitions = new Map<string, RelayTransition>();
  // One timer, for the earliest relay deadline.
  private timer: ReturnType<typeof setTimeout> | undefined;
  private timerAt = Infinity;
  // The simulated instant already reached: the relay clock never goes back past it.
  private floor = -Infinity;
  // While a relay step runs: its simulated instant, from which the transitions it starts are timed.
  private stepAt: number | null = null;

  constructor(private readonly hooks: RelayClockHooks) {}

  now(): number {
    return Math.max(performance.now(), this.floor);
  }

  schedule(id: string, target: boolean, progress = 0): void {
    this.cancel(id);
    const duration = (target ? RELAY_ACTUATION_MS : RELAY_RELEASE_MS) * this.hooks.multiplier();
    const now = this.stepAt ?? this.now();
    this.transitions.set(id, {
      target, duration,
      startedAt: now - progress * duration,
      deadline: now + (1 - progress) * duration,
    });
    this.arm();
  }

  cancel(id: string): void {
    // the timer stays armed: when it fires with nothing due it is set for the next deadline
    this.transitions.delete(id);
  }

  clear(): void {
    this.transitions.clear();
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.timerAt = Infinity;
  }

  // budget: how long the due steps may run before the page is drawn; the rest continue after it
  run(budget = RELAY_STEP_BUDGET_MS): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.timerAt = Infinity;
    const started = performance.now();
    let stepped = false;
    for (let deadline = this.nextDeadline(); deadline <= this.now(); deadline = this.nextDeadline()) {
      if (stepped && performance.now() - started > budget) break;
      this.floor = Math.max(this.floor, deadline);
      for (const [id, pending] of [...this.transitions]) {
        if (pending.deadline > deadline) continue;
        this.transitions.delete(id);
        this.hooks.switchRelay(id, pending.target);
      }
      this.stepAt = deadline;
      try {
        this.hooks.recalculate();
      } finally {
        this.stepAt = null;
      }
      stepped = true;
    }
    if (stepped) this.hooks.redraw();
    this.arm();
  }

  private nextDeadline(): number {
    let earliest = Infinity;
    for (const transition of this.transitions.values()) earliest = Math.min(earliest, transition.deadline);
    return earliest;
  }

  private arm(): void {
    // a running relay step arms the timer once, at its end
    if (this.stepAt !== null) return;
    const deadline = this.nextDeadline();
    if (deadline >= this.timerAt && this.timer !== undefined) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.timerAt = Infinity;
    if (deadline === Infinity) return;
    this.timerAt = deadline;
    this.timer = setTimeout(() => {
      // the timer fires at the deadline (or later); with fake timers performance.now() lags behind
      this.floor = Math.max(this.floor, deadline);
      this.timer = undefined;
      this.timerAt = Infinity;
      this.run();
    }, Math.max(0, deadline - this.now()));
  }
}
