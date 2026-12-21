// Whether two terminals can be joined by a new wire.
import { CircuitComponent, CircuitWire, PendingGroupConnection, WireEndpoint } from './circuit';
import { customPins, groupIndexes, portGroup } from './custom-pins';
import { equalData } from './project-file';

export type ConnectionCheck =
  | { kind: 'new' }
  /** The same terminal twice: nothing to do. */
  | { kind: 'none' }
  | { kind: 'refused'; message: string }
  /** A group to a single terminal: the member of the group must be chosen first. */
  | { kind: 'group'; pending: PendingGroupConnection };

export function checkConnection(from: WireEndpoint, to: WireEndpoint, components: CircuitComponent[], wires: CircuitWire[]): ConnectionCheck {
  if (from.id === to.id && from.side === to.side) return { kind: 'none' };
  const component = (id: string) => components.find((item) => item.id === id);
  const fromGroup = groupIndexes(component(from.id)?.custom, from.side);
  const toGroup = groupIndexes(component(to.id)?.custom, to.side);
  if (fromGroup && toGroup && !equalData(fromGroup, toGroup)) return { kind: 'refused', message: 'Connect groups with the same indexes.' };
  if (!!fromGroup !== !!toGroup) {
    const group = fromGroup ? from : to;
    const definition = component(group.id)?.custom;
    const pin = definition && customPins(definition).find((entry) => entry.side === group.side);
    if (!definition || !pin) return { kind: 'refused', message: 'The terminal group is no longer available.' };
    return {
      kind: 'group',
      pending: {
        from, to, group, name: pin.name,
        members: pin.ports.map((port) => ({
          side: port.id,
          label: `${pin.name}[${portGroup(definition, port)?.index}] (${port.name})`,
        })),
      },
    };
  }
  const duplicate = wires.some((wire) =>
    (wire.from.id === from.id && wire.from.side === from.side && wire.to.id === to.id && wire.to.side === to.side) ||
    (wire.to.id === from.id && wire.to.side === from.side && wire.from.id === to.id && wire.from.side === to.side),
  );
  return duplicate ? { kind: 'refused', message: 'These terminals are already connected.' } : { kind: 'new' };
}
