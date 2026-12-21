import relayLamp from '../../public/relay-lamp.json';
import { arrangeLayout, chooseCoilSwaps, relayFlowRotations } from './arrange';
import { readProject } from './project-file';

describe('arrange', () => {
  const { components, wires } = readProject(relayLamp)!;

  it('puts the switch left of the relay and the lamp right of it', () => {
    const result = arrangeLayout(components, wires, () => false);
    if (typeof result === 'string') throw new Error(result);
    const x = (label: string) => result.layout.get(components.find((item) => item.label === label)!.id)!.x;
    const [battery, toggle, relay, lamp] = components.map((item) => item.label);
    expect(x(toggle)).toBeLessThan(x(relay));
    expect(x(relay)).toBeLessThan(x(lamp));
    expect(result.layout.has(components.find((item) => item.label === battery)!.id)).toBe(true);
  });

  it('leaves a relay that already reads from switch to lamp unturned, and swaps no coil without coil wires', () => {
    const relay = components.find((item) => item.type === 'relay_spdt')!;
    expect(relayFlowRotations(components, wires).get(relay.id)).toBe(0);
    expect(chooseCoilSwaps(components, []).size).toBe(0);
  });
});
