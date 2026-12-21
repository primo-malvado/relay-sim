import relayLamp from '../../public/relay-lamp.json';
import { readProject } from './project-file';
import { buildNetwork, expandCircuit, solveNetwork } from './simulation';

describe('simulation', () => {
  it('powers the coil when the switch closes, and the lamp once the relay has pulled in', () => {
    const { components, wires } = readProject(relayLamp)!;
    const { items, wires: expanded, bridges, scopes, dropped } = expandCircuit(components, wires, new Map());
    expect(dropped).toEqual([]);
    const network = buildNetwork(items, expanded, bridges, scopes);
    const coil = network.coils[0];
    const lamp = network.lamps[0];
    const toggle = components.find((item) => item.type === 'switch')!;
    const relay = components.find((item) => item.type === 'relay_spdt')!;

    expect(solveNetwork(network).isLoadEnergized(coil.a, coil.b)).toBe(false);
    toggle.on = true;
    expect(solveNetwork(network).isLoadEnergized(coil.a, coil.b)).toBe(true);
    expect(solveNetwork(network).isLoadEnergized(lamp.a, lamp.b)).toBe(false);
    relay.energized = true;
    expect(solveNetwork(network).isLoadEnergized(lamp.a, lamp.b)).toBe(true);
  });

  it('keeps the insides of custom components between runs and drops the ones that left', () => {
    const internal = new Map([['\u0000custom:["gone","x"]', { id: 'x' } as never]]);
    expect(expandCircuit([], [], internal).dropped).toEqual(['\u0000custom:["gone","x"]']);
    expect(internal.size).toBe(0);
  });
});
