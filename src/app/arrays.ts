// Arrays (input, output and lamp arrays) and the 7-segment digit: their definitions, indexes and resizing.
import { equalData } from './project-file';
import { CircuitComponent, CircuitWire, CustomDefinition, CustomPort } from './circuit';
import { arrayMembers, groupIndexes, groupSide } from './custom-pins';
import { lampArrayPorts } from './geometry';

export function arrayPorts(item: CircuitComponent): Omit<CustomPort, 'id'>[] {
  const members = arrayMembers(item.custom);
  if (!members) return [];
  return members.map((member) => ({
    name: `${item.label.trim()}[${member.index}]`,
    direction: member.direction,
    endpoint: { id: item.id, side: member.side },
    groupName: item.label.trim(),
    groupIndex: member.index,
  }));
}

export function arrayNamesAreUnique(items: CircuitComponent[]): boolean {
  const groups = new Set<string>();
  for (const item of items) {
    if ((item.type === 'input' || item.type === 'output') && item.groupName?.trim()) {
      groups.add(groupSide(item.type, item.groupName.trim()));
    }
  }
  for (const item of items) {
    const members = arrayMembers(item.custom);
    if (!members) continue;
    const name = item.label.trim();
    const key = groupSide(members[0].direction, name);
    if (!name || groups.has(key)) return false;
    groups.add(key);
  }
  return true;
}

/** The kind of array this component is, or null when it is not an array. */
export function arrayKind(item: CircuitComponent): 'input' | 'output' | 'lamp' | null {
  if (item.type !== 'custom' || !item.custom) return null;
  if (item.custom.sevenSegment) return null;
  if (item.custom.lampArray) return 'lamp';
  return arrayMembers(item.custom)?.[0]?.direction ?? null;
}

export function arrayIndexesOf(item: CircuitComponent): number[] {
  if (item.custom?.lampArray) return lampArrayPorts(item.custom).map((port) => port.groupIndex!);
  return (arrayMembers(item.custom) ?? []).map((member) => member.index);
}

export function arrayDefinition(direction: 'input' | 'output' | 'lamp', indexes: number[]): CustomDefinition {
  const components: CircuitComponent[] = [];
  const ports: CustomPort[] = [];
  const wires: CircuitWire[] = [];
  if (direction === 'lamp') {
    indexes.forEach((index, position) => {
      const id = `lamp-${position}`;
      components.push({ id, type: 'lamp', x: 300, y: 70 + position * 80, label: `${index}`, on: false, energized: false });
      ports.push({ id: `input-port-${position}`, name: `bus${index}`, direction: 'input',
        endpoint: { id, side: 'left' }, groupName: 'bus', groupIndex: index });
      if (position) {
        wires.push({ id: `return-${position}`, from: { id: 'lamp-0', side: 'right' },
          to: { id, side: 'right' }, energized: false });
      }
    });
    ports.push({ id: 'return', name: 'V-', direction: 'input', endpoint: { id: 'lamp-0', side: 'right' } });
    return { id: `relay-lamp-array:${indexes.join(',')}`, name: 'Lamp array', components, ports, wires, lampArray: true };
  }
  indexes.forEach((index, position) => {
    const inputId = `input-${position}`;
    const outputId = `output-${position}`;
    const groupedInput = direction === 'output';
    components.push(
      { id: inputId, type: 'input', x: 150, y: 70 + position * 45, label: groupedInput ? `bus${index}` : `${index}`,
        on: false, energized: false, ...(groupedInput ? { groupName: 'bus', groupIndex: index } : {}) },
      { id: outputId, type: 'output', x: 500, y: 70 + position * 45, label: groupedInput ? `${index}` : `bus${index}`,
        on: false, energized: false, ...(!groupedInput ? { groupName: 'bus', groupIndex: index } : {}) },
    );
    ports.push(
      { id: `input-port-${position}`, name: groupedInput ? `bus${index}` : `${index}`, direction: 'input', endpoint: { id: inputId, side: 'right' } },
      { id: `output-port-${position}`, name: groupedInput ? `${index}` : `bus${index}`, direction: 'output', endpoint: { id: outputId, side: 'left' } },
    );
    wires.push({ id: `wire-${position}`, from: { id: inputId, side: 'right' }, to: { id: outputId, side: 'left' }, energized: false });
  });
  return {
    id: `relay-array:${direction}:${indexes.join(',')}`,
    name: direction === 'input' ? 'Input array' : 'Output array',
    components, ports, wires, arrayDirection: direction,
  };
}

/** "0, 1, 2, 3" as sorted indexes; null unless 2 to 32 distinct non-negative integers. */
export function parseArrayIndexes(text: string): number[] | null {
  const parts = text.split(',').map((part) => part.trim());
  const indexes = parts.map(Number);
  if (parts.length < 2 || parts.length > 32 ||
      parts.some((part, index) => !/^\d+$/.test(part) || !Number.isSafeInteger(indexes[index])) ||
      new Set(indexes).size !== indexes.length) return null;
  return indexes.sort((a, b) => a - b);
}

export const SEVEN_SEGMENTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

/** A 7-segment digit: seven lamps (segments a-g, grouped as seg0-seg6) sharing V-. */
export function sevenSegmentDefinition(): CustomDefinition {
  const components: CircuitComponent[] = [];
  const ports: CustomPort[] = [];
  const wires: CircuitWire[] = [];
  SEVEN_SEGMENTS.forEach((segment, index) => {
    const id = `segment-${segment}`;
    components.push({ id, type: 'lamp', x: 300, y: 70 + index * 80, label: segment, on: false, energized: false });
    ports.push({ id: `input-port-${index}`, name: segment, direction: 'input',
      endpoint: { id, side: 'left' }, groupName: 'seg', groupIndex: index });
    if (index) {
      wires.push({ id: `return-${index}`, from: { id: 'segment-a', side: 'right' }, to: { id, side: 'right' }, energized: false });
    }
  });
  ports.push({ id: 'return', name: 'V-', direction: 'input', endpoint: { id: 'segment-a', side: 'right' } });
  return { id: 'relay-seven-segment', name: '7-segment digit', components, ports, wires, sevenSegment: true };
}

/**
 * Replaces a placed array's definition. A terminal of an index that remains keeps its connections
 * (and the grouped terminal keeps all of them); connections to removed indexes are deleted.
 */
export function resizeArray(item: CircuitComponent, definition: CustomDefinition, components: CircuitComponent[], wires: CircuitWire[]):
  { components: CircuitComponent[]; wires: CircuitWire[]; removed: number; count: number } | null {
  const old = item.custom;
  if (!old || !components.includes(item)) return null;
  const key = (custom: CustomDefinition, port: CustomPort): string | null => {
    if (port.id === 'return') return 'return';
    const position = /^(input|output)-port-(\d+)$/.exec(port.id);
    const indexes = custom.lampArray
      ? custom.ports.filter((entry) => entry.groupName === 'bus').map((entry) => entry.groupIndex!)
      : (arrayMembers(custom) ?? []).map((member) => member.index);
    return position && indexes[Number(position[2])] !== undefined ? `${position[1]}:${indexes[Number(position[2])]}` : null;
  };
  const renamed = new Map<string, string>();
  for (const port of definition.ports) {
    const k = key(definition, port);
    const previous = k && old.ports.find((entry) => key(old, entry) === k);
    if (previous) renamed.set(previous.id, port.id);
  }
  const oldPorts = new Set(old.ports.map((port) => port.id));
  const side = (end: CircuitWire['from']): string | null =>
    end.id !== item.id || !oldPorts.has(end.side) ? end.side : renamed.get(end.side) ?? null;
  const defaultName = old.lampArray ? 'Lamp array' : old.name;
  const replacement = { ...item, custom: structuredClone(definition), label: item.label === defaultName ? definition.name : item.label };
  const resized = components.map((entry) => entry === item ? replacement : entry);
  // a group-to-group connection joins the members by position, so both groups need the same indexes
  const groupsMatch = (a: CircuitWire['from'], b: CircuitWire['from']): boolean => {
    const first = groupIndexes(resized.find((entry) => entry.id === a.id)?.custom, a.side);
    const second = groupIndexes(resized.find((entry) => entry.id === b.id)?.custom, b.side);
    return !first || !second || equalData(first, second);
  };
  let removed = 0;
  const kept = wires.flatMap((wire) => {
    const from = side(wire.from);
    const to = side(wire.to);
    const moved = from === null || to === null ? null
      : from === wire.from.side && to === wire.to.side ? wire
      : { ...wire, from: { ...wire.from, side: from }, to: { ...wire.to, side: to } };
    if (!moved || ((moved.from.id === item.id || moved.to.id === item.id) && !groupsMatch(moved.from, moved.to))) {
      removed++;
      return [];
    }
    return [moved];
  });
  return { components: resized, wires: kept, removed, count: arrayIndexesOf(replacement).length };
}
