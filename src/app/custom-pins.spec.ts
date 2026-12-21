import { CircuitComponent, CustomDefinition, CustomPort } from './circuit';
import { arrayMembers, customPins, groupIndexes, RELAY_PINS, SWAPPED_RELAY_PINS } from './custom-pins';

const marker = (id: string, type: 'input' | 'output'): CircuitComponent =>
  ({ id, type, x: 0, y: 0, label: id, on: false, energized: false, rotation: 0 }) as CircuitComponent;
const port = (id: string, direction: 'input' | 'output', extra: Partial<CustomPort> = {}): CustomPort =>
  ({ id, name: id, direction, endpoint: { id: `m-${id}`, side: 'right' }, ...extra }) as CustomPort;

describe('custom pins', () => {
  it('joins ports with the same group name into one pin, ordered by index', () => {
    const ports = [port('b1', 'input', { groupName: 'b', groupIndex: 1 }), port('b0', 'input', { groupName: 'b', groupIndex: 0 }), port('y', 'output')];
    const definition = { id: 'd', name: 'd', components: ports.map((p) => marker(`m-${p.id}`, p.direction)), wires: [], ports } as CustomDefinition;
    const pins = customPins(definition);
    expect(pins.map((pin) => [pin.side, pin.ports.map((p) => p.id)])).toEqual([['group:input:b', ['b0', 'b1']], ['y', ['y']]]);
    expect(customPins(definition)).toBe(pins);
    expect(groupIndexes(definition, 'group:input:b')).toEqual([0, 1]);
    expect(groupIndexes(definition, 'y')).toBeNull();
  });

  it('reads an array: one group on one side, one single pin per index on the other', () => {
    const ports = [port('a0', 'input', { groupName: 'a', groupIndex: 0 }), port('a1', 'input', { groupName: 'a', groupIndex: 1 }),
      { ...port('o0', 'output'), name: '0' }, { ...port('o1', 'output'), name: '1' }];
    const definition = { id: 'arr', name: 'arr', arrayDirection: 'output', components: ports.map((p) => marker(`m-${p.id}`, p.direction)), wires: [], ports } as CustomDefinition;
    expect(arrayMembers(definition)).toEqual([{ direction: 'output', index: 0, side: 'o0' }, { direction: 'output', index: 1, side: 'o1' }]);
  });

  it('swaps only the coil holes of a relay', () => {
    const at = (pins: typeof RELAY_PINS, side: string) => pins.find((pin) => pin.side === side)!;
    expect([at(SWAPPED_RELAY_PINS, 'A1').y, at(SWAPPED_RELAY_PINS, 'A2').y]).toEqual([at(RELAY_PINS, 'A2').y, at(RELAY_PINS, 'A1').y]);
    expect(at(SWAPPED_RELAY_PINS, 'COM')).toEqual(at(RELAY_PINS, 'COM'));
  });
});
