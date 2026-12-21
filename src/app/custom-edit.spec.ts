import { CircuitComponent, CircuitTab, CircuitWire, CustomDefinition } from './circuit';
import { definitionFromSelection, editDefinition } from './custom-edit';

const part = (id: string, type: string, label = id) =>
  ({ id, type, x: 0, y: 0, label, on: false, energized: false, rotation: 0 }) as CircuitComponent;
const inside = (): { components: CircuitComponent[]; wires: CircuitWire[] } => ({
  components: [part('i', 'input', 'in'), part('o', 'output', 'out')],
  wires: [{ id: 'w', from: { id: 'i', side: 'right' }, to: { id: 'o', side: 'left' }, energized: false }],
});
const original: CustomDefinition = { id: 'buf', name: 'Buffer', ...inside(), ports: [
  { id: 'p-in', name: 'in', direction: 'input', endpoint: { id: 'i', side: 'right' } },
  { id: 'p-out', name: 'out', direction: 'output', endpoint: { id: 'o', side: 'left' } },
] };
const tab = (id: number, components: CircuitComponent[], extra: object): CircuitTab =>
  ({ id, components, wires: [], projectName: 'p', selected: null, tool: 'select', relayDelayMultiplier: 1, ...extra }) as unknown as CircuitTab;

describe('editing a custom component', () => {
  it('renames the component everywhere it is used, in the circuit and in the library', () => {
    const used = { ...part('c', 'custom', 'Buffer'), custom: structuredClone(original) };
    const tabs = [tab(0, [used], { original: null, parentId: null }), tab(1, [], { original, parentId: 0 })];
    const { components, wires } = inside();
    const edit = editDefinition(original, 1, 'Repeater', components, wires, tabs, [structuredClone(original)]);
    if (typeof edit === 'string') throw new Error(edit);
    expect(edit.updatedLibrary.map((entry) => entry.name)).toEqual(['Repeater']);
    expect(edit.projectTab.components[0].label).toBe('Repeater');
    expect(edit.projectTab.components[0].custom?.name).toBe('Repeater');
  });

  it('refuses a component that contains itself', () => {
    const { components, wires } = inside();
    components.push({ ...part('self', 'custom', 'Buffer'), custom: structuredClone(original) });
    const tabs = [tab(0, [], { original: null, parentId: null }), tab(1, [], { original, parentId: 0 })];
    expect(editDefinition(original, 1, 'Buffer', components, wires, tabs, [])).toBe('A component cannot contain itself, directly or indirectly.');
  });

  it('makes a component from the selection, with its named markers as terminals', () => {
    const { components, wires } = inside();
    const definition = definitionFromSelection('Buffer', components, wires, new Set(['i', 'o']));
    if (typeof definition === 'string') throw new Error(definition);
    expect(definition.ports.map((port) => [port.name, port.direction])).toEqual([['in', 'input'], ['out', 'output']]);
    expect(definition.wires).toHaveLength(1);
    expect(definitionFromSelection('', components, wires, new Set(['i', 'o']))).toMatch(/^Choose a name/);
  });
});
