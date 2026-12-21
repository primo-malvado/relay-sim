import { CircuitComponent, CircuitWire } from './circuit';
import { pinsOf } from './geometry';
import { WireRouter } from './wire-router';

const part = (id: string, x: number): CircuitComponent =>
  ({ id, type: 'lamp', x, y: 100, label: id, on: false, energized: false, rotation: 0 }) as CircuitComponent;

describe('WireRouter', () => {
  const setup = (hidden = false) => {
    const components = [part('a', 100), part('b', 600)];
    const wires: CircuitWire[] = [{ id: 'w', from: { id: 'a', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false }];
    const router = new WireRouter({
      components: () => components, wires: () => wires, size: () => ({ width: 5600, height: 3400 }),
      hidden: () => hidden, physicalPin: (item, side) => pinsOf(item).find((pin) => pin.side === side),
      dragged: () => undefined, redraw: () => undefined,
    });
    return { components, wires, router };
  };

  it('routes a wire between two terminals, and again after a component moves', () => {
    const { components, wires, router } = setup();
    router.beginCheck();
    const first = router.route(wires[0]);
    expect(first).toEqual({ path: expect.stringMatching(/^M 202 /), blocked: false, points: expect.any(Array), net: expect.any(String) });
    router.endCheck();
    components[1].x = 900;
    router.beginCheck();
    expect(router.route(wires[0]).path).not.toBe(first.path);
  });

  it('does not route a wire drawn as a marker', () => {
    const { wires, router } = setup(true);
    expect(router.route(wires[0])).toEqual({ path: '', blocked: false });
  });
});
