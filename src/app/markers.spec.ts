import { CircuitComponent, CircuitWire } from './circuit';
import { MarkerConnections } from './markers';

const part = (id: string, type: string, label = id) =>
  ({ id, type, x: 0, y: 0, label, on: false, energized: false, rotation: 0 }) as CircuitComponent;
const wire = (id: string, from: [string, string], to: [string, string]): CircuitWire =>
  ({ id, from: { id: from[0], side: from[1] }, to: { id: to[0], side: to[1] }, energized: false }) as CircuitWire;

describe('marker connections', () => {
  it('draws a battery wire as a polarity marker on the other end', () => {
    const circuit = { components: [part('b', 'battery'), part('l', 'lamp')], wires: [wire('w', ['b', 'right'], ['l', 'left'])] };
    const markers = new MarkerConnections(circuit);
    expect(markers.hiddenConnection(circuit.wires[0])).toBe(true);
    expect(markers.powerConnections(circuit.components[1], 'left').map((entry) => entry.polarity)).toEqual(['+']);
    expect(markers.powerConnections(circuit.components[1], 'right')).toEqual([]);
  });

  it('draws a wire from a battery-fed Input marker as the marker, and keeps other wires', () => {
    const circuit = {
      components: [part('b', 'battery'), part('i', 'input', 'A'), part('l', 'lamp'), part('s', 'switch')],
      wires: [wire('feed', ['b', 'right'], ['i', 'left']), wire('use', ['i', 'right'], ['l', 'left']), wire('plain', ['s', 'right'], ['l', 'right'])],
    };
    const markers = new MarkerConnections(circuit);
    expect(markers.inputConnections(circuit.components[2], 'left').map((entry) => entry.source.label)).toEqual(['A']);
    expect(markers.hiddenConnection(circuit.wires[2])).toBe(false);
  });
});
