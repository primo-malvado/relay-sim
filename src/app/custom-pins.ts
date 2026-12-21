// Pins of the built-in components and of custom components (their ports, port groups and arrays).
import { CircuitComponent, CustomDefinition, CustomPin, CustomPort, RELAY_PAD_PX, RELAY_PADS_MM, RELAY_WIDTH, TerminalPin } from './circuit';

export const RELAY_PINS: TerminalPin[] = RELAY_PADS_MM.map(([side, name]) => {
  const { x, y } = RELAY_PAD_PX[side];
  const left = x < RELAY_WIDTH / 2;
  return { side, name, label: '', x, y: y + 10, labelX: left ? -2 : RELAY_WIDTH + 2, labelY: y, align: left ? 'right-label' : 'left-label' };
});
// The coil has no polarity: a swap exchanges the A1 and A2 holes (top and bottom left), names kept.
export const SWAPPED_RELAY_PINS: TerminalPin[] = RELAY_PINS.map((pin) => {
  const other = { A1: 'A2', A2: 'A1' }[pin.side];
  const hole = RELAY_PINS.find((entry) => entry.side === other);
  return hole ? { ...hole, side: pin.side, name: pin.name } : pin;
});
export const SIMPLE_PINS: TerminalPin[] = [
  { side: 'left', name: 'left', x: 0, y: 58 },
  { side: 'right', name: 'right', x: 136, y: 58 },
];

// customPins runs for every terminal on every change detection; the result is kept per definition
// while its ports and their markers' groups are unchanged.
const customPinsCache = new WeakMap<CustomDefinition, { ports: CustomPort[]; signature: unknown[]; pins: CustomPin[] }>();

export function groupSide(direction: 'input' | 'output', name: string): string {
  return `group:${direction}:${name}`;
}

export function portGroup(definition: CustomDefinition, port: CustomPort): { name: string; index: number | undefined } | undefined {
  if (port.groupName !== undefined) return { name: port.groupName.trim(), index: port.groupIndex };
  const marker = definition.components.find((item) => item.id === port.endpoint.id);
  if ((marker?.type === 'input' || marker?.type === 'output') && marker.groupName?.trim()) {
    return { name: marker.groupName.trim(), index: marker.groupIndex };
  }
  return undefined;
}

function customPinsSignature(definition: CustomDefinition): unknown[] {
  const signature: unknown[] = [];
  for (const port of definition.ports) {
    const marker = definition.components.find((item) => item.id === port.endpoint.id);
    signature.push(port, port.id, port.name, port.direction, port.groupName, port.groupIndex, port.endpoint.id,
      marker, marker?.type, marker?.groupName, marker?.groupIndex);
  }
  return signature;
}

export function customPins(definition: CustomDefinition): CustomPin[] {
  const cached = customPinsCache.get(definition);
  if (cached && cached.ports === definition.ports && cached.signature.length === definition.ports.length * 11) {
    let same = true;
    let index = 0;
    for (const port of definition.ports) {
      const marker = cached.signature[index + 7] as CircuitComponent | undefined;
      if (cached.signature[index] !== port || cached.signature[index + 1] !== port.id || cached.signature[index + 2] !== port.name ||
          cached.signature[index + 3] !== port.direction || cached.signature[index + 4] !== port.groupName ||
          cached.signature[index + 5] !== port.groupIndex || cached.signature[index + 6] !== port.endpoint.id ||
          (marker ? !definition.components.includes(marker) || cached.signature[index + 8] !== marker.type ||
            cached.signature[index + 9] !== marker.groupName || cached.signature[index + 10] !== marker.groupIndex
            : definition.components.some((item) => item.id === port.endpoint.id))) {
        same = false;
        break;
      }
      index += 11;
    }
    if (same) return cached.pins;
  }
  const pins = computeCustomPins(definition);
  customPinsCache.set(definition, { ports: definition.ports, signature: customPinsSignature(definition), pins });
  return pins;
}

function computeCustomPins(definition: CustomDefinition): CustomPin[] {
  const pins: CustomPin[] = [];
  for (const port of definition.ports) {
    const name = portGroup(definition, port)?.name;
    if (!name) {
      pins.push({ side: port.id, name: port.name, direction: port.direction, ports: [port] });
      continue;
    }
    const side = groupSide(port.direction, name);
    let group = pins.find((pin) => pin.side === side);
    if (!group) {
      group = { side, name, direction: port.direction, ports: [] };
      pins.push(group);
    }
    group.ports.push(port);
  }
  for (const pin of pins) {
    if (pin.ports.length > 1) {
      pin.ports.sort((a, b) =>
        portGroup(definition, a)!.index! - portGroup(definition, b)!.index!);
    }
  }
  return pins;
}

export function groupIndexes(definition: CustomDefinition | undefined, side: string): number[] | null {
  if (!definition) return null;
  const pin = customPins(definition).find((entry) => entry.side === side);
  if (!pin || pin.ports.length < 2) return null;
  return pin.ports.map((port) => portGroup(definition, port)!.index!);
}

export function arrayMembers(definition: CustomDefinition | undefined): { direction: 'input' | 'output'; index: number; side: string }[] | null {
  if (!definition) return null;
  const legacy = definition.id.match(/^relay-array:(input|output):[\d,]+(?:~\d+)?$/);
  const direction = definition.arrayDirection ?? (legacy?.[1] === 'input' ? 'input' : legacy?.[1] === 'output' ? 'output' : undefined);
  if (!direction) return null;
  const pins = customPins(definition);
  const groups = pins.filter((pin) => pin.direction !== direction && pin.ports.length > 1);
  const scalars = pins.filter((pin) => pin.direction === direction && pin.ports.length === 1);
  if (groups.length !== 1 || scalars.length !== groups[0].ports.length || pins.length !== scalars.length + 1) return null;
  const indexes = groups[0].ports.map((port) => portGroup(definition, port)?.index);
  if (indexes.some((index) => index === undefined)) return null;
  const members: { direction: 'input' | 'output'; index: number; side: string }[] = [];
  for (const index of indexes) {
    const scalar = scalars.find((pin) => pin.name === String(index));
    if (index === undefined || !scalar) return null;
    members.push({ direction, index, side: scalar.side });
  }
  return members;
}

export function groupForMember(definition: CustomDefinition | undefined, side: string): CustomPin | undefined {
  return definition && customPins(definition).find((pin) =>
    pin.ports.length > 1 && pin.ports.some((port) => port.id === side));
}

/** Whether a side is a terminal of a custom component: one of its ports, or one of its (grouped) pins. */
export function isCustomTerminal(definition: CustomDefinition, side: string): boolean {
  return definition.ports.some((port) => port.id === side) || customPins(definition).some((pin) => pin.side === side);
}
