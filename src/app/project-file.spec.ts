import relayLamp from '../../public/relay-lamp.json';
import { CircuitComponent } from './circuit';
import { readLibrary, readProject, readStoredDefinitions, storeComponents, storedLibrary, withProjectDefinitions } from './project-file';

describe('project file', () => {
  it('reads a saved project, with its name and its wires', () => {
    const project = readProject(relayLamp)!;
    expect(project.name).toBe('Relay and lamp');
    expect(project.components.map((item) => item.type)).toEqual(['battery', 'switch', 'relay_spdt', 'lamp']);
    expect(project.wires.length).toBe(relayLamp.wires.length);
    expect(project.components.every((item) => !item.energized)).toBe(true);
  });

  it('rejects what is not a project, and drops a wire to a terminal that does not exist', () => {
    expect(readProject(null)).toBeNull();
    expect(readProject({ version: 3, components: [], wires: [] })).toBeNull();
    const broken = structuredClone(relayLamp);
    broken.wires[0].to.side = 'nowhere';
    expect(readProject(broken)!.wires.length).toBe(relayLamp.wires.length - 1);
  });

  it('stores custom components with their definitions apart, and reads them back', () => {
    const lamp = { id: 'l', type: 'lamp', x: 0, y: 0, label: 'L', on: false, energized: false, rotation: 0 } as CircuitComponent;
    const input = { ...lamp, id: 'i', type: 'input', label: 'in' } as CircuitComponent;
    const definition = { id: 'def', name: 'Lamp box', components: [input, lamp], wires: [{ id: 'w', from: { id: 'i', side: 'right' }, to: { id: 'l', side: 'left' } }],
      ports: [{ id: 'p', name: 'in', direction: 'input' as const, endpoint: { id: 'i', side: 'left' } }] };
    const box = { ...lamp, id: 'c', type: 'custom', label: 'box', custom: definition } as CircuitComponent;
    const stored = storeComponents([box, box]);
    expect(stored.definitions.map((entry) => entry.id)).toEqual(['def']);
    expect(stored.components.map((item) => item.customId)).toEqual(['def', 'def']);
    expect(readStoredDefinitions(stored.definitions)?.get('def')?.name).toBe('Lamp box');
  });

  it('stores the component library and reads it back; adds the definitions a project uses that it lacks, once', () => {
    const lamp = { id: 'l', type: 'lamp', x: 0, y: 0, label: 'L', on: false, energized: false, rotation: 0 } as CircuitComponent;
    const input = { ...lamp, id: 'i', type: 'input', label: 'in' } as CircuitComponent;
    const definition = { id: 'def', name: 'Lamp box', components: [input, lamp], wires: [{ id: 'w', from: { id: 'i', side: 'right' }, to: { id: 'l', side: 'left' }, energized: false }],
      ports: [{ id: 'p', name: 'in', direction: 'input' as const, endpoint: { id: 'i', side: 'left' } }] };
    expect(readLibrary(JSON.parse(JSON.stringify(storedLibrary([definition]))))?.map((entry) => entry.name)).toEqual(['Lamp box']);
    expect(readLibrary({ version: 2, roots: ['missing'], definitions: [] })).toBeNull();
    const box = { ...lamp, id: 'c', type: 'custom', custom: definition } as CircuitComponent;
    const first = withProjectDefinitions([], [box]);
    expect([first.library.length, first.added]).toEqual([1, true]);
    expect(withProjectDefinitions(first.library, [box]).added).toBe(false);
  });
});
