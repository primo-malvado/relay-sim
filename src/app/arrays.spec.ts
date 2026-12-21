import { arrayDefinition, arrayIndexesOf, arrayKind, parseArrayIndexes, resizeArray, sevenSegmentDefinition } from './arrays';
import { CircuitComponent, CircuitWire } from './circuit';
import { isCustomDefinition } from './project-file';

const placed = (definition: ReturnType<typeof arrayDefinition>): CircuitComponent =>
  ({ id: 'arr', type: 'custom', x: 0, y: 0, label: definition.name, on: false, energized: false, rotation: 0, custom: definition }) as CircuitComponent;

describe('arrays', () => {
  it('reads indexes, sorted, and refuses fewer than 2, repeats or non-integers', () => {
    expect(parseArrayIndexes('3, 0, 1')).toEqual([0, 1, 3]);
    for (const bad of ['5', '1, 1', '1, -2', '1, x']) expect(parseArrayIndexes(bad), bad).toBeNull();
  });

  it('builds valid input, output and lamp arrays and a valid 7-segment digit', () => {
    for (const direction of ['input', 'output', 'lamp'] as const) {
      const definition = arrayDefinition(direction, [0, 2, 5]);
      expect(isCustomDefinition(definition), direction).toBe(true);
      expect(arrayKind(placed(definition))).toBe(direction);
      expect(arrayIndexesOf(placed(definition))).toEqual([0, 2, 5]);
    }
    expect(isCustomDefinition(sevenSegmentDefinition())).toBe(true);
    expect(arrayKind(placed(sevenSegmentDefinition()))).toBeNull();
  });

  it('keeps the connections of the indexes that remain and drops the others when resized', () => {
    const item = placed(arrayDefinition('output', [0, 1, 2]));
    const lamp = { id: 'l', type: 'lamp', x: 0, y: 0, label: 'L', on: false, energized: false, rotation: 0 } as CircuitComponent;
    const wire = (id: string, side: string): CircuitWire => ({ id, from: { id: 'arr', side }, to: { id: 'l', side: 'left' }, energized: false });
    const result = resizeArray(item, arrayDefinition('output', [0, 1]), [item, lamp], [wire('keep', 'output-port-1'), wire('drop', 'output-port-2')])!;
    expect(result.wires.map((entry) => entry.id)).toEqual(['keep']);
    expect(result.removed).toBe(1);
    expect(result.count).toBe(2);
  });
});
