// Saving the edits to a custom component's definition: the new definition, and every tab and library
// entry that uses it, updated; or why it cannot be saved.
import { arrayNamesAreUnique, arrayPorts } from './arrays';
import { CircuitComponent, CircuitTab, CircuitWire, CustomDefinition, CustomPort } from './circuit';
import { arrayMembers, customPins, groupIndexes, isCustomTerminal } from './custom-pins';
import { pinsOf } from './geometry';
import { equalData, isCustomDefinition, sameCustomDefinition } from './project-file';

const isTerminal = (item: CircuitComponent, side: string): boolean =>
  item.type === 'custom' && item.custom ? isCustomTerminal(item.custom, side) : pinsOf(item).some((pin) => pin.side === side);

/**
 * `components` and `wires` are the edited circuit of the tab `sessionId`, which edits `original`.
 * Returns the message to show when the edit cannot be saved.
 */
export function editDefinition(original: CustomDefinition, sessionId: number, name: string, components: CircuitComponent[],
  wires: CircuitWire[], tabs: CircuitTab[], library: CustomDefinition[]):
  { projectTab: CircuitTab; updatedTabs: CircuitTab[]; updatedLibrary: CustomDefinition[] } | string {
  if (!arrayNamesAreUnique(components)) {
    return 'Give each input or output array a distinct, non-empty label.';
  }
  const componentsById = new Map(components.map((item) => [item.id, item]));
  const ports: CustomPort[] = [];
  for (const port of original.ports) {
    const item = componentsById.get(port.endpoint.id);
    if (!item || !isTerminal(item, port.endpoint.side)) continue;
    if (item.type === 'input' || item.type === 'output') {
      ports.push({ ...port, name: item.label.trim() });
    } else if (port.groupName !== undefined && arrayMembers(item.custom)) {
      ports.push({ ...port, groupName: item.label.trim(), name: `${item.label.trim()}[${port.groupIndex}]` });
    } else {
      ports.push(structuredClone(port));
    }
  }
  const usedIds = new Set(original.ports.map((port) => port.id));
  for (const item of components) {
    const candidates: Omit<CustomPort, 'id'>[] = item.type === 'input' || item.type === 'output'
      ? [{ name: item.label.trim(), direction: item.type, endpoint: { id: item.id, side: item.type === 'input' ? 'right' : 'left' } }]
      : arrayPorts(item);
    for (const candidate of candidates) {
      if (ports.some((port) => port.endpoint.id === candidate.endpoint.id &&
          (item.type === 'input' || item.type === 'output' || port.endpoint.side === candidate.endpoint.side))) continue;
      let index = 0;
      while (usedIds.has(`port-${index}`)) index++;
      const id = `port-${index}`;
      usedIds.add(id);
      ports.push({ id, ...candidate });
    }
  }
  const arrayDirection = original.arrayDirection ?? arrayMembers(original)?.[0]?.direction;
  const replacement: CustomDefinition = {
    id: original.id,
    name,
    components: structuredClone(components),
    wires: structuredClone(wires),
    ports,
    ...(arrayDirection ? { arrayDirection } : {}),
    ...(original.lampArray ? { lampArray: true as const } : {}),
    ...(original.sevenSegment ? { sevenSegment: true as const } : {}),
  };
  if (arrayDirection && !arrayMembers(replacement)) {
    return 'An array must retain its indexed terminals and matching grouped terminal.';
  }
  if (!isCustomDefinition(replacement)) {
    return 'Choose a name and valid terminals. Each group needs at least two unique, non-negative indexes.';
  }
  const matchingIds = new Set([original.id]);
  if (library.some((entry) => entry.id === original.id &&
      !sameCustomDefinition(entry, original))) {
    for (const entry of library) {
      if (sameCustomDefinition(entry, original)) matchingIds.add(entry.id);
    }
  }
  const matches = (definition: CustomDefinition): boolean =>
    matchingIds.has(definition.id) && sameCustomDefinition(definition, original);
  const containsTarget = (items: CircuitComponent[]): boolean => items.some((item) =>
    item.type === 'custom' && !!item.custom && (matches(item.custom) || containsTarget(item.custom.components)));
  if (containsTarget(replacement.components)) {
    return 'A component cannot contain itself, directly or indirectly.';
  }
  const removed = new Set(original.ports.filter((port) =>
    !ports.some((entry) => entry.id === port.id)).map((port) => port.id));
  const oldArray = arrayMembers(original);
  const newArray = arrayMembers(replacement);
  for (const member of oldArray ?? []) {
    if (!newArray?.some((entry) => entry.side === member.side && entry.index === member.index)) removed.add(member.side);
  }
  const oldPins = customPins(original);
  const newPins = customPins(replacement);
  for (const pin of oldPins) {
    const updated = newPins.find((entry) => entry.side === pin.side);
    const oldIndexes = groupIndexes(original, pin.side);
    const newIndexes = groupIndexes(replacement, pin.side);
    if (!updated || !equalData(pin.ports.map((port) => port.id), updated.ports.map((port) => port.id)) ||
        !equalData(oldIndexes, newIndexes)) {
      removed.add(pin.side);
      if (pin.ports.length > 1) pin.ports.forEach((port) => removed.add(port.id));
    }
  }
  const hasConnectedRemovedPort = (items: CircuitComponent[], wires: CircuitWire[], parentPorts: CustomPort[]): boolean => {
    for (const item of items) {
      if (item.type !== 'custom' || !item.custom) continue;
      if (matches(item.custom) &&
          (wires.some((wire) => [wire.from, wire.to].some((end) => end.id === item.id && removed.has(end.side))) ||
           parentPorts.some((port) => port.endpoint.id === item.id && removed.has(port.endpoint.side)))) return true;
      if (hasConnectedRemovedPort(item.custom.components, item.custom.wires, item.custom.ports)) return true;
    }
    return false;
  };
  if (removed.size && (tabs.some((tab) => tab.id !== sessionId &&
        hasConnectedRemovedPort(tab.components, tab.wires, tab.original?.ports ?? [])) ||
      library.some((entry) => hasConnectedRemovedPort(entry.components, entry.wires, entry.ports)))) {
    return 'A removed terminal is connected, or a connected terminal group has changed. Disconnect it from all circuits before saving.';
  }
  const updateDefinition = (definition: CustomDefinition): CustomDefinition => {
    if (matches(definition)) return { ...replacement, id: definition.id };
    return { ...definition, components: updateComponents(definition.components) };
  };
  const updateComponents = (items: CircuitComponent[]): CircuitComponent[] => items.map((item) => {
    if (item.type !== 'custom' || !item.custom) return item;
    const isTarget = matches(item.custom);
    return {
      ...item,
      label: isTarget && item.label === original.name ? name : item.label,
      custom: updateDefinition(item.custom),
    };
  });
  const updatedTabs: CircuitTab[] = tabs.map((tab) => {
    if (tab.id === sessionId) return tab;
    if (tab.original === null) return { ...tab, components: updateComponents(tab.components) };
    return { ...tab, original: updateDefinition(tab.original), components: updateComponents(tab.components) };
  });
  const projectTab = updatedTabs.find((tab) => tab.original === null);
  if (!projectTab) {
    return 'The original circuit is unavailable; changes were not applied.';
  }
  const updatedLibrary = library.map(updateDefinition);
  if (!library.some(matches)) updatedLibrary.push(replacement);
  if (updatedLibrary.some((entry) => !isCustomDefinition(entry)) ||
      updatedTabs.some((tab) => tab.id !== sessionId &&
        tab.components.some((item) => item.type === 'custom' && !isCustomDefinition(item.custom)))) {
    return 'The edited component would make a containing circuit invalid.';
  }
  return { projectTab, updatedTabs, updatedLibrary };
}

/** A new custom component from the selected part of a circuit; its named Input and Output markers and arrays become its terminals. */
export function definitionFromSelection(name: string, components: CircuitComponent[], wires: CircuitWire[], selection: ReadonlySet<string>): CustomDefinition | string {
  const selected = components.filter((item) => selection.has(item.id));
  const markers = selected.filter((item) => item.type === 'input' || item.type === 'output');
  const arrays = selected.flatMap((item) => arrayPorts(item));
  if (!name || (!markers.length && !arrays.length) || markers.some((item) => !item.label.trim())) {
    return 'Choose a name and at least one named Input or Output component or array.';
  }
  if (!arrayNamesAreUnique(selected)) {
    return 'Give each input or output array a distinct, non-empty label.';
  }
  const exposed: Omit<CustomPort, 'id'>[] = [
    ...markers.map((item) => ({
      name: item.label.trim(),
      direction: item.type === 'input' ? 'input' as const : 'output' as const,
      endpoint: { id: item.id, side: item.type === 'input' ? 'right' : 'left' },
    })),
    ...arrays,
  ];
  const definition: CustomDefinition = {
    id: crypto.randomUUID(),
    name,
    components: structuredClone(selected),
    wires: structuredClone(wires.filter((wire) => selection.has(wire.from.id) && selection.has(wire.to.id))),
    ports: exposed.map((port, index) => ({
      id: `port-${index}`,
      ...port,
    })),
  };
  if (!isCustomDefinition(definition)) {
    return 'Invalid circuit or terminal group. Each group needs at least two unique, non-negative indexes.';
  }
  return definition;
}
