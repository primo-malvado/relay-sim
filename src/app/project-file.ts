// Reading, validating and writing saved projects and custom component definitions.
import { CircuitComponent, CircuitWire, CustomDefinition, CustomPort, isComponentType, isTerminalSide, RelayDelayMultiplier, StoredComponent, StoredDefinition, TerminalSide, WireEndpoint } from './circuit';
import { arrayMembers, customPins, groupIndexes, groupSide, isCustomTerminal, RELAY_PINS, SIMPLE_PINS } from './custom-pins';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function readPinLabels(value: unknown): Partial<Record<TerminalSide, string>> | undefined {
  if (!isRecord(value)) return undefined;
  const labels: Partial<Record<TerminalSide, string>> = {};
  for (const side of ['COM', 'NC', 'NO', 'A1', 'A2'] as const) {
    if (typeof value[side] === 'string') labels[side] = value[side].slice(0, 32);
  }
  return Object.keys(labels).length ? labels : undefined;
}

export function isRelayDelayMultiplier(value: unknown): value is RelayDelayMultiplier {
  return value === 1 || value === 10 || value === 100 || value === 1000;
}

export function equalData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value: unknown, index: number) => equalData(value, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && equalData(a[key], b[key]));
}

export function sameCustomDefinition(a: CustomDefinition, b: CustomDefinition): boolean {
  return a.name === b.name && equalData(a.components, b.components) &&
    equalData(a.wires, b.wires) && equalData(a.ports, b.ports) &&
    a.lampArray === b.lampArray && a.sevenSegment === b.sevenSegment &&
    (a.arrayDirection ?? arrayMembers(a)?.[0]?.direction) ===
      (b.arrayDirection ?? arrayMembers(b)?.[0]?.direction);
}

export function storeComponents(components: CircuitComponent[]): {
  components: StoredComponent[];
  definitions: StoredDefinition[];
} {
  const definitions: StoredDefinition[] = [];
  const originals: { definition: CustomDefinition; id: string }[] = [];
  const ids = new Set<string>();
  const storeDefinition = (definition: CustomDefinition): string => {
    const existing = originals.find((entry) => entry.definition.id === definition.id &&
      sameCustomDefinition(entry.definition, definition));
    if (existing) return existing.id;
    let id = definition.id;
    let suffix = 2;
    while (ids.has(id)) id = `${definition.id}~${suffix++}`;
    ids.add(id);
    originals.push({ definition, id });
    definitions.push({ ...definition, id, components: storeList(definition.components) });
    return id;
  };
  const storeList = (items: CircuitComponent[]): StoredComponent[] => items.map((item) => {
    const { custom, ...stored } = item;
    if (item.type !== 'custom') return stored;
    if (!custom) throw new Error('Custom component has no definition.');
    return { ...stored, customId: storeDefinition(custom) };
  });
  return { components: storeList(components), definitions };
}

export function readStoredDefinitions(value: unknown): Map<string, CustomDefinition> | null {
  if (!Array.isArray(value)) return null;
  const raw = new Map<string, Record<string, unknown>>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry['id'] !== 'string' || !entry['id'] || raw.has(entry['id'])) return null;
    raw.set(entry['id'], entry);
  }
  const resolved = new Map<string, CustomDefinition>();
  const active = new Set<string>();
  const resolve = (id: string, depth: number): CustomDefinition | null => {
    if (depth > 20 || active.has(id)) return null;
    const cached = resolved.get(id);
    if (cached) return cached;
    const definition = raw.get(id);
    if (!definition || !Array.isArray(definition['components'])) return null;
    active.add(id);
    const components: unknown[] = [];
    for (const item of definition['components']) {
      if (!isRecord(item)) return null;
      if (item['type'] === 'custom') {
        if (typeof item['customId'] !== 'string' || 'custom' in item) return null;
        const nested = resolve(item['customId'], depth + 1);
        if (!nested) return null;
        const { customId, ...rest } = item;
        components.push({ ...rest, custom: nested });
      } else {
        if ('customId' in item || 'custom' in item) return null;
        components.push(item);
      }
    }
    active.delete(id);
    const expanded = { ...definition, components };
    if (!isCustomDefinition(expanded)) return null;
    if (!expanded.arrayDirection) {
      const members = arrayMembers(expanded);
      if (members) expanded.arrayDirection = members[0].direction;
    }
    resolved.set(id, expanded);
    return expanded;
  };
  for (const id of raw.keys()) {
    if (!resolve(id, 0)) return null;
  }
  return resolved;
}

export function readGroupedComponent(value: unknown): CustomDefinition | null {
  if (isCustomDefinition(value)) return value;
  if (!isRecord(value) || value['version'] !== 2 || value['kind'] !== 'grouped-circuit' ||
      typeof value['root'] !== 'string') return null;
  const definitions = readStoredDefinitions(value['definitions']);
  return definitions?.get(value['root']) ?? null;
}

export function isCustomDefinition(value: unknown, depth = 0): value is CustomDefinition {
  if (depth > 20 || !isRecord(value) || typeof value['id'] !== 'string' ||
      typeof value['name'] !== 'string' || !value['name'].trim() ||
      !Array.isArray(value['components']) || !Array.isArray(value['wires']) || !Array.isArray(value['ports']) ||
      (value['arrayDirection'] !== undefined && value['arrayDirection'] !== 'input' && value['arrayDirection'] !== 'output') ||
      (value['lampArray'] !== undefined && value['lampArray'] !== true) ||
      (value['sevenSegment'] !== undefined && (value['sevenSegment'] !== true || value['lampArray'] !== undefined)) ||
      !value['components'].length || !value['ports'].length) return false;
  const components = new Map<string, Record<string, unknown>>();
  const nestedDefinitions = new Map<string, CustomDefinition>();
  for (const entry of value['components'] as unknown[]) {
    if (!isRecord(entry) || typeof entry['id'] !== 'string' || !entry['id'] ||
        components.has(entry['id']) || !isComponentType(entry['type']) ||
        typeof entry['x'] !== 'number' || typeof entry['y'] !== 'number' ||
        typeof entry['label'] !== 'string' ||
        (entry['groupName'] !== undefined && typeof entry['groupName'] !== 'string') ||
        (entry['groupIndex'] !== undefined && (typeof entry['groupIndex'] !== 'number' ||
          !Number.isSafeInteger(entry['groupIndex']) || entry['groupIndex'] < 0))) return false;
    if (entry['type'] === 'custom') {
      if (!isCustomDefinition(entry['custom'], depth + 1)) return false;
      nestedDefinitions.set(entry['id'], entry['custom']);
    }
    components.set(entry['id'], entry);
  }
  const validEndpoint = (endpoint: unknown): boolean => {
    if (!isRecord(endpoint) || typeof endpoint['id'] !== 'string' || typeof endpoint['side'] !== 'string') return false;
    const component = components.get(endpoint['id']);
    if (!component) return false;
    if (component['type'] === 'custom') {
      const definition = nestedDefinitions.get(endpoint['id']);
      return !!definition && (definition.ports.some((port) => port.id === endpoint['side']) ||
        customPins(definition).some((pin) => pin.side === endpoint['side']));
    }
    return component['type'] === 'relay_spdt'
      ? RELAY_PINS.some((pin) => pin.side === endpoint['side'])
      : SIMPLE_PINS.some((pin) => pin.side === endpoint['side']);
  };
  const ports = new Set<string>();
  for (const port of value['ports'] as unknown[]) {
    if (!isRecord(port) || typeof port['id'] !== 'string' || !port['id'] || ports.has(port['id']) ||
        typeof port['name'] !== 'string' || !port['name'].trim() ||
        (port['groupName'] !== undefined && (typeof port['groupName'] !== 'string' || !port['groupName'].trim())) ||
        (port['groupName'] === undefined && port['groupIndex'] !== undefined) ||
        (port['groupName'] !== undefined && (typeof port['groupIndex'] !== 'number' ||
          !Number.isSafeInteger(port['groupIndex']) || port['groupIndex'] < 0)) ||
        (port['direction'] !== 'input' && port['direction'] !== 'output') || !validEndpoint(port['endpoint'])) return false;
    ports.add(port['id']);
  }
  const groups = new Map<string, Set<number>>();
  for (const port of value['ports'] as CustomPort[]) {
    const marker = components.get(port.endpoint.id)!;
    if (marker['type'] !== 'input' && marker['type'] !== 'output') {
      const nested = nestedDefinitions.get(port.endpoint.id);
      if (nested &&
          customPins(nested).some((pin) => pin.side === port.endpoint.side && pin.ports.length > 1)) return false;
      if (nested && port.groupName !== undefined) {
        const members = arrayMembers(nested);
        if (members && !members.some((member) => member.side === port.endpoint.side &&
            member.index === port.groupIndex && member.direction === port.direction)) return false;
      }
    }
    const name = port.groupName?.trim() ??
      ((marker['type'] === 'input' || marker['type'] === 'output') && typeof marker['groupName'] === 'string'
        ? marker['groupName'].trim() : '');
    if (!name) continue;
    const index = port.groupName !== undefined ? port.groupIndex : marker['groupIndex'];
    if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0) return false;
    const side = groupSide(port.direction, name);
    if (ports.has(side)) return false;
    const indexes = groups.get(side) ?? new Set<number>();
    if (indexes.has(index)) return false;
    indexes.add(index);
    groups.set(side, indexes);
  }
  if ([...groups.values()].some((indexes) => indexes.size < 2)) return false;
  if (value['sevenSegment']) {
    const segmentPorts = (value['ports'] as CustomPort[]).filter((port) => port.groupName === 'seg');
    if (segmentPorts.length !== 7 ||
        new Set(segmentPorts.map((port) => port.endpoint.id)).size !== 7 ||
        !equalData(segmentPorts.map((port) => port.groupIndex).sort(), [0, 1, 2, 3, 4, 5, 6]) ||
        segmentPorts.some((port) => port.direction !== 'input' || port.endpoint.side !== 'left' ||
          components.get(port.endpoint.id)?.['type'] !== 'lamp')) return false;
  }
  if (value['lampArray']) {
    const lampPorts = (value['ports'] as CustomPort[]).filter((port) => port.groupName === 'bus');
    if (lampPorts.length < 2 || lampPorts.length > 32 ||
        new Set(lampPorts.map((port) => port.endpoint.id)).size !== lampPorts.length ||
        lampPorts.some((port) => port.direction !== 'input' || port.endpoint.side !== 'left' ||
          components.get(port.endpoint.id)?.['type'] !== 'lamp')) return false;
  }
  const groupFor = (endpoint: WireEndpoint): number[] | null => {
    return groupIndexes(nestedDefinitions.get(endpoint.id), endpoint.side);
  };
  const validWires = (value['wires'] as unknown[]).every((wire) => {
    if (!isRecord(wire) || typeof wire['id'] !== 'string' ||
        !validEndpoint(wire['from']) || !validEndpoint(wire['to'])) return false;
    const from = groupFor(wire['from'] as WireEndpoint);
    const to = groupFor(wire['to'] as WireEndpoint);
    return !from && !to || !!from && !!to && equalData(from, to);
  });
  if (!validWires) return false;
  if (value['arrayDirection'] !== undefined) {
    const definition: CustomDefinition = {
      id: value['id'], name: value['name'], components: value['components'] as CircuitComponent[],
      wires: value['wires'] as CircuitWire[], ports: value['ports'] as CustomPort[],
      arrayDirection: value['arrayDirection'],
    };
    if (!arrayMembers(definition)) return false;
  }
  return true;
}

/** Reads a saved project (version 1, or 2 with its definitions apart). Null when it is not a valid project;
 * components and wires that are only malformed are dropped, as before. */
export function readProject(value: unknown): {
  components: CircuitComponent[]; wires: CircuitWire[]; name?: string; relayDelayMultiplier?: RelayDelayMultiplier;
} | null {
  if (!isRecord(value) || (value['version'] !== 1 && value['version'] !== 2) ||
      !Array.isArray(value['components']) || !Array.isArray(value['wires'])) return null;
  let projectComponents: unknown[] = value['components'];
  if (value['version'] === 2) {
    const definitions = readStoredDefinitions(value['definitions']);
    if (!definitions) return null;
    const expanded: unknown[] = [];
    for (const item of projectComponents) {
      if (!isRecord(item)) return null;
      if (item['type'] === 'custom') {
        if (typeof item['customId'] !== 'string' || 'custom' in item) return null;
        const definition = definitions.get(item['customId']);
        if (!definition) return null;
        const { customId, ...rest } = item;
        expanded.push({ ...rest, custom: definition });
      } else {
        if ('customId' in item || 'custom' in item) return null;
        expanded.push(item);
      }
    }
    projectComponents = expanded;
  }
  if (projectComponents.some((item: unknown) => isRecord(item) && item['type'] === 'custom' &&
      !isCustomDefinition(item['custom']))) return null;
  const loadedComponents = projectComponents.filter((item): item is CircuitComponent =>
    isRecord(item) && isComponentType(item['type']) &&
    typeof item['id'] === 'string' && typeof item['x'] === 'number' &&
    typeof item['y'] === 'number' && typeof item['label'] === 'string',
  ).map((item) => ({
    ...item,
    on: item.on === true,
    energized: false,
    rotation: typeof item.rotation === 'number' ? ((item.rotation % 360) + 360) % 360 : 0,
    intervalMs: item.type === 'clock' && typeof item.intervalMs === 'number'
      ? Math.max(100, Math.min(5000, Math.round(item.intervalMs)))
      : item.type === 'clock' ? 1000 : undefined,
    pinLabels: readPinLabels(item['pinLabels']),
  }));
  const componentsById = new Map(loadedComponents.map((item) => [item.id, item]));
  const validEndpoint = (endpoint: Record<string, unknown>): boolean => {
    if (typeof endpoint['id'] !== 'string' || typeof endpoint['side'] !== 'string') return false;
    const item = componentsById.get(endpoint['id']);
    if (!item) return false;
    if (item.type !== 'custom') return isTerminalSide(endpoint['side']);
    return item.custom ? isCustomTerminal(item.custom, endpoint['side']) : SIMPLE_PINS.some((pin) => pin.side === endpoint['side']);
  };
  for (const wire of value['wires']) {
    if (!isRecord(wire) || !isRecord(wire['from']) || !isRecord(wire['to'])) continue;
    const from = wire['from'];
    const to = wire['to'];
    if (typeof from['id'] !== 'string' || typeof from['side'] !== 'string' ||
        typeof to['id'] !== 'string' || typeof to['side'] !== 'string') continue;
    const invalidGroupEndpoint = (endpoint: Record<string, unknown>, id: string, side: string): boolean => {
      const definition = componentsById.get(id)?.custom;
      return !validEndpoint(endpoint) && !!definition &&
        (side.startsWith('group:') || definition.ports.some((port) => port.id === side));
    };
    if (invalidGroupEndpoint(from, from['id'], from['side']) ||
        invalidGroupEndpoint(to, to['id'], to['side'])) return null;
    if (!validEndpoint(from) || !validEndpoint(to)) continue;
    const fromGroup = groupIndexes(componentsById.get(from['id'])?.custom, from['side']);
    const toGroup = groupIndexes(componentsById.get(to['id'])?.custom, to['side']);
    if ((fromGroup || toGroup) && (!fromGroup || !toGroup || !equalData(fromGroup, toGroup))) return null;
  }
  const loadedWires = value['wires'].filter((wire): wire is CircuitWire =>
    isRecord(wire) && typeof wire['id'] === 'string' &&
    isRecord(wire['from']) && isRecord(wire['to']) &&
    validEndpoint(wire['from']) && validEndpoint(wire['to']),
  ).map((wire) => ({
    id: wire.id,
    from: wire.from,
    to: wire.to,
    energized: false,
  }));
  return {
    components: loadedComponents,
    wires: loadedWires,
    name: typeof value['name'] === 'string' ? value['name'] : undefined,
    relayDelayMultiplier: isRelayDelayMultiplier(value['relayDelayMultiplier']) ? value['relayDelayMultiplier'] : undefined,
  };
}

/** The saved component library: version 2 (definitions apart, `roots` in order) or a plain list. Null when invalid. */
export function readLibrary(value: unknown): CustomDefinition[] | null {
  if (Array.isArray(value) && value.every((entry: unknown) => isCustomDefinition(entry))) return value;
  if (!isRecord(value) || value['version'] !== 2 || !Array.isArray(value['roots'])) return null;
  const definitions = readStoredDefinitions(value['definitions']);
  if (!definitions || value['roots'].some((id: unknown) => typeof id !== 'string' || !definitions.has(id))) return null;
  return value['roots'].map((id: string) => definitions.get(id)!);
}

export function storedLibrary(library: CustomDefinition[]): { version: 2; roots: (string | undefined)[]; definitions: StoredDefinition[] } {
  const { components, definitions } = storeComponents(library.map((definition, index) => ({
    id: `library-${index}`, type: 'custom', x: 0, y: 0, label: definition.name,
    on: false, energized: false, custom: definition,
  })));
  return { version: 2, roots: components.map((item) => item.customId), definitions };
}

/**
 * The library with every custom definition used by `components` (nested ones too) that it lacks. A
 * different definition under an id already taken gets a new id.
 */
export function withProjectDefinitions(current: CustomDefinition[], components: CircuitComponent[]): { library: CustomDefinition[]; added: boolean } {
  const library = [...current];
  let added = false;
  const byId = new Map(library.map((definition) => [definition.id, definition]));
  const visited = new Set<CustomDefinition>();
  const register = (definition: CustomDefinition): void => {
    if (visited.has(definition)) return;
    visited.add(definition);
    const existing = byId.get(definition.id);
    if (!existing || (!sameCustomDefinition(existing, definition) &&
        !library.some((entry) => sameCustomDefinition(entry, definition)))) {
      const copy = structuredClone(definition);
      if (existing) {
        do {
          copy.id = crypto.randomUUID();
        } while (byId.has(copy.id));
      }
      library.push(copy);
      byId.set(copy.id, copy);
      added = true;
    }
    for (const component of definition.components) {
      if (component.type === 'custom' && component.custom) register(component.custom);
    }
  };
  for (const component of components) {
    if (component.type === 'custom' && component.custom) register(component.custom);
  }
  return { library, added };
}

export interface ProjectFile {
  version: 2;
  name: string;
  relayDelayMultiplier: RelayDelayMultiplier;
  components: StoredComponent[];
  definitions: StoredDefinition[];
  wires: CircuitWire[];
}

/** A circuit as it is saved: version 2, custom definitions apart. */
export function projectFile(sourceComponents: CircuitComponent[], sourceWires: CircuitWire[], name: string, delay: RelayDelayMultiplier): ProjectFile {
  const { components, definitions } = storeComponents(sourceComponents);
  return {
    version: 2,
    name: name.trim() || 'New circuit',
    relayDelayMultiplier: delay,
    components,
    definitions,
    wires: sourceWires,
  };
}
