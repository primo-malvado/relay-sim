import { RelayClock } from './relay-clock';

describe('RelayClock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const clockWith = (multiplier = 1) => {
    const switched: [string, boolean][] = [];
    const hooks = { multiplier: () => multiplier, switchRelay: (id: string, target: boolean) => switched.push([id, target]),
      recalculate: vi.fn(), redraw: vi.fn() };
    return { clock: new RelayClock(hooks), switched, hooks };
  };

  it('pulls a relay in after 20 ms and releases it after 10 ms, times the Delay multiplier', () => {
    const { clock, switched } = clockWith(10);
    clock.schedule('r', true);
    vi.advanceTimersByTime(199);
    expect(switched).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(switched).toEqual([['r', true]]);
    clock.schedule('r', false);
    vi.advanceTimersByTime(100);
    expect(switched).toEqual([['r', true], ['r', false]]);
  });

  it('recalculates once per step and redraws, and a cancelled or cleared relay never switches', () => {
    const { clock, switched, hooks } = clockWith();
    clock.schedule('a', true);
    clock.schedule('b', true);
    clock.cancel('b');
    vi.advanceTimersByTime(20);
    expect(switched).toEqual([['a', true]]);
    expect(hooks.recalculate).toHaveBeenCalledTimes(1);
    expect(hooks.redraw).toHaveBeenCalledTimes(1);
    clock.schedule('c', true);
    clock.clear();
    vi.advanceTimersByTime(100);
    expect(switched).toEqual([['a', true]]);
  });
});
