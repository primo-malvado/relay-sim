import { CircuitComponent } from './circuit';
import { ClockTimers } from './clock-timers';

describe('ClockTimers', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('toggles a clock every interval while it is live, and stops when it is not', () => {
    const clock = { id: 'c', type: 'clock', intervalMs: 100, on: false } as CircuitComponent;
    let live = true;
    const pulses: boolean[] = [];
    const timers = new ClockTimers({ live: () => live, beforePulse: () => undefined, afterPulse: () => pulses.push(clock.on) });
    timers.start(clock);
    vi.advanceTimersByTime(250);
    expect(pulses).toEqual([true, false]);
    live = false;
    vi.advanceTimersByTime(500);
    expect(pulses).toEqual([true, false]);
  });

  it('ignores what is not a clock, and stopAll stops every clock', () => {
    const afterPulse = vi.fn();
    const timers = new ClockTimers({ live: () => true, beforePulse: () => undefined, afterPulse });
    timers.start({ id: 's', type: 'switch', on: false } as CircuitComponent);
    timers.start({ id: 'c', type: 'clock', intervalMs: 100, on: false } as CircuitComponent);
    timers.stopAll();
    vi.advanceTimersByTime(1000);
    expect(afterPulse).not.toHaveBeenCalled();
  });
});
