import { arrayDefinition } from './arrays';
import { CircuitComponent, CircuitWire } from './circuit';
import { checkConnection } from './connections';

const lamp = (id: string) => ({ id, type: 'lamp', x: 0, y: 0, label: id, on: false, energized: false, rotation: 0 }) as CircuitComponent;
const end = (id: string, side: string) => ({ id, side });

describe('checkConnection', () => {
  const components = [lamp('a'), lamp('b')];
  const wires: CircuitWire[] = [{ id: 'w', from: end('a', 'right'), to: end('b', 'left'), energized: false }];

  it('accepts a new wire, ignores a terminal joined to itself, and refuses a duplicate either way round', () => {
    expect(checkConnection(end('a', 'left'), end('b', 'right'), components, wires)).toEqual({ kind: 'new' });
    expect(checkConnection(end('a', 'left'), end('a', 'left'), components, wires)).toEqual({ kind: 'none' });
    expect(checkConnection(end('b', 'left'), end('a', 'right'), components, wires)).toEqual({ kind: 'refused', message: 'These terminals are already connected.' });
  });

  it('asks which member when a group meets a single terminal', () => {
    const array = { ...lamp('arr'), type: 'custom', custom: arrayDefinition('output', [0, 1]) } as CircuitComponent;
    const result = checkConnection(end('arr', 'group:input:bus'), end('a', 'left'), [...components, array], wires);
    expect(result.kind).toBe('group');
    if (result.kind === 'group') expect(result.pending.members.map((member) => member.label)).toEqual(['bus[0] (bus0)', 'bus[1] (bus1)']);
  });
});
