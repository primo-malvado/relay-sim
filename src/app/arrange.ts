// The Arrange layout: where each component goes, and which way relays and coils turn.
import { CircuitComponent, CircuitWire, isSwitchLike, Point, TerminalPin, TerminalSide, WireEndpoint } from './circuit';
import { RELAY_PINS, SIMPLE_PINS, SWAPPED_RELAY_PINS } from './custom-pins';
import { componentBounds, componentSize, directionForPin, physicalPinOf, pinsOf, positionForPin } from './geometry';

/**
 * Arrange: inputs on the left, outputs on the right, relays turned to follow the flow. Returns each
 * component's new centre and rotation, or the message to show when the circuit does not fit.
 */
export function arrangeLayout(items: CircuitComponent[], wires: CircuitWire[], hidden: (wire: CircuitWire) => boolean):
  { layout: Map<string, Point>; rotations: Map<string, number | undefined> } | string {
  const flowRotations = relayFlowRotations(items, wires);
  const components = items.map((item) => ({
    ...item,
    rotation: flowRotations.get(item.id) ?? item.rotation,
  }));
  const groups: CircuitComponent[][] = Array.from({ length: 7 }, () => []);
  const top = 70;
  const availableHeight = 730;
  const minGap = 24;
  const height = (item: CircuitComponent): number => {
    const bounds = componentBounds(item);
    return bounds.bottom - bounds.top;
  };
  const fits = (group: CircuitComponent[], item: CircuitComponent): boolean =>
    group.reduce((sum, component) => sum + height(component), 0) + height(item) + minGap * group.length <= availableHeight;
  const originalOrder = (a: CircuitComponent, b: CircuitComponent): number =>
    a.y - b.y || a.x - b.x || a.id.localeCompare(b.id);
  const switches = components.filter((item) => isSwitchLike(item.type)).sort(originalOrder);
  const lamps = components.filter((item) => item.type === 'lamp').sort(originalOrder);
  const batteries = components.filter((item) => item.type === 'battery').sort(originalOrder);
  const middle = components.filter((item) => item.type !== 'switch' && item.type !== 'lamp' && item.type !== 'battery');
  let leftColumn = 0;
  let rightColumn = 6;

  for (const item of switches) {
    while (leftColumn < rightColumn && !fits(groups[leftColumn], item)) leftColumn++;
    if (!fits(groups[leftColumn], item)) {
      return 'There is not enough space to arrange the circuit on this workbench.';
    }
    groups[leftColumn].push(item);
  }
  for (const item of lamps) {
    while (rightColumn > leftColumn && !fits(groups[rightColumn], item)) rightColumn--;
    if (rightColumn <= leftColumn || !fits(groups[rightColumn], item)) {
      return 'There is not enough space to arrange the circuit on this workbench.';
    }
    groups[rightColumn].push(item);
  }

  for (const item of batteries) {
    if (fits(groups[0], item)) groups[0].push(item);
    else middle.push(item);
  }

  const neighbors = new Map(components.map((item) => [item.id, new Set<string>()]));
  const edges = wires.filter((wire) => !hidden(wire) &&
    wire.from.id !== wire.to.id && neighbors.has(wire.from.id) && neighbors.has(wire.to.id));
  for (const wire of edges) {
    neighbors.get(wire.from.id)?.add(wire.to.id);
    neighbors.get(wire.to.id)?.add(wire.from.id);
  }
  const distances = (sources: CircuitComponent[]): Map<string, number> => {
    const result = new Map(sources.map((item) => [item.id, 0]));
    const queue = [...result.keys()];
    for (let index = 0; index < queue.length; index++) {
      const id = queue[index];
      for (const next of neighbors.get(id) ?? []) {
        if (result.has(next)) continue;
        result.set(next, result.get(id)! + 1);
        queue.push(next);
      }
    }
    return result;
  };
  const fromInputs = distances(switches);
  const fromOutputs = distances(lamps);
  const firstMiddle = leftColumn + 1;
  const lastMiddle = rightColumn - 1;
  const preferredColumn = (item: CircuitComponent): number => {
    const fromInput = fromInputs.get(item.id);
    const fromOutput = fromOutputs.get(item.id);
    if (fromInput !== undefined && fromOutput !== undefined) {
      return Math.round(leftColumn + (rightColumn - leftColumn) * fromInput / (fromInput + fromOutput));
    }
    if (fromInput !== undefined) return leftColumn + fromInput;
    if (fromOutput !== undefined) return rightColumn - fromOutput;
    return Math.round((leftColumn + rightColumn) / 2);
  };
  middle.sort((a, b) => height(b) - height(a) || originalOrder(a, b));
  for (const item of middle) {
    const preferred = Math.max(firstMiddle, Math.min(lastMiddle, preferredColumn(item)));
    const columns = Array.from({ length: Math.max(0, lastMiddle - firstMiddle + 1) }, (_, index) => firstMiddle + index)
      .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || groups[a].length - groups[b].length || a - b);
    const column = columns.find((index) => fits(groups[index], item));
    if (column === undefined) {
      return 'There is not enough space to arrange the circuit on this workbench.';
    }
    groups[column].push(item);
  }
  groups.forEach((group) => group.sort(originalOrder));

  const occupiedColumns = groups.map((group, index) => group.length ? index : -1).filter((index) => index >= 0);
  const horizontalGap = occupiedColumns.length > 1 ? Math.min(210, 1180 / (occupiedColumns.length - 1)) : 0;
  const positions = (): Map<string, Point> => {
    const result = new Map<string, Point>();
    groups.forEach((group, column) => {
      if (!group.length) return;
      const x = occupiedColumns.length === 1
        ? column === 0 ? 110 : column === 6 ? 1290 : 700
        : 110 + occupiedColumns.indexOf(column) * horizontalGap;
      const totalHeight = group.reduce((sum, item) => sum + height(item), 0);
      const gap = group.length > 1 ? Math.min(110, (availableHeight - totalHeight) / (group.length - 1)) : 0;
      let y = top + (availableHeight - totalHeight - gap * (group.length - 1)) / 2;
      for (const item of group) {
        result.set(item.id, { x, y: y + height(item) / 2 });
        y += height(item) + gap;
      }
    });
    return result;
  };
  const score = (): number => {
    const locations = positions();
    const placed = components.map((item) => {
      const point = locations.get(item.id)!;
      const { width, height: componentHeight } = componentSize(item);
      return { ...item, x: point.x - width / 2, y: point.y - componentHeight / 2 };
    });
    const placedById = new Map(placed.map((item) => [item.id, item]));
    const swapped = chooseCoilSwaps(placed, wires.filter((wire) => !hidden(wire)));
    const endpoint = (wireEnd: WireEndpoint): { point: Point; direction: Point } => {
      const item = placedById.get(wireEnd.id)!;
      const pins = item.type === 'custom' ? pinsOf(item) : item.type !== 'relay_spdt' ? SIMPLE_PINS :
        swapped.has(item.id) ? SWAPPED_RELAY_PINS : RELAY_PINS;
      const pin = pins.find((entry) => entry.side === wireEnd.side);
      return { point: positionForPin(item, pin), direction: directionForPin(item, pin) };
    };
    const segments = edges.map((wire) => {
      const from = endpoint(wire.from);
      const to = endpoint(wire.to);
      return { a: from.point, b: to.point, fromDirection: from.direction, toDirection: to.direction, wire };
    });
    const cross = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    let total = segments.reduce((sum, segment) => {
      const dx = segment.b.x - segment.a.x;
      const dy = segment.b.y - segment.a.y;
      return sum + Math.hypot(dx, dy) +
        Math.max(0, -dx * segment.fromDirection.x - dy * segment.fromDirection.y) +
        Math.max(0, dx * segment.toDirection.x + dy * segment.toDirection.y);
    }, 0);
    for (let i = 0; i < segments.length; i++) {
      const first = segments[i];
      for (let j = i + 1; j < segments.length; j++) {
        const second = segments[j];
        if (first.wire.from.id === second.wire.from.id || first.wire.from.id === second.wire.to.id ||
          first.wire.to.id === second.wire.from.id || first.wire.to.id === second.wire.to.id) continue;
        if (cross(first.a, first.b, second.a) * cross(first.a, first.b, second.b) < 0 &&
          cross(second.a, second.b, first.a) * cross(second.a, second.b, first.b) < 0) total += 700;
      }
    }
    return total;
  };

  let best = score();
  const groupFits = (group: CircuitComponent[]): boolean =>
    group.reduce((sum, component) => sum + height(component), 0) +
    minGap * (group.length - 1) <= availableHeight;
  for (let pass = 0; pass < 6; pass++) {
    let improved = false;
    for (const group of groups) {
      for (let index = 0; index < group.length - 1; index++) {
        [group[index], group[index + 1]] = [group[index + 1], group[index]];
        const candidate = score();
        if (candidate + 0.01 < best) {
          best = candidate;
          improved = true;
        } else {
          [group[index], group[index + 1]] = [group[index + 1], group[index]];
        }
      }
    }
    for (const group of groups) {
      for (const item of group) {
        if (!neighbors.get(item.id)?.size) continue;
        const original = item.rotation;
        let chosen = original;
        for (const rotation of flowRotations.has(item.id) ? [flowRotations.get(item.id)!] : [0, 90, 180, 270]) {
          item.rotation = rotation;
          if (!groupFits(group)) continue;
          const candidate = score();
          if (candidate + 0.01 < best) {
            best = candidate;
            chosen = rotation;
            improved = true;
          }
        }
        item.rotation = chosen;
      }
    }
    if (!improved) {
      const byId = new Map(components.map((item) => [item.id, item]));
      const groupById = new Map(groups.flatMap((group) => group.map((item) => [item.id, group] as const)));
      const seen = new Set<string>();
      for (const wire of edges) {
        const first = byId.get(wire.from.id)!;
        const second = byId.get(wire.to.id)!;
        const key = JSON.stringify([first.id, second.id].sort());
        if (seen.has(key)) continue;
        seen.add(key);
        const originalFirst = first.rotation;
        const originalSecond = second.rotation;
        let chosenFirst = originalFirst;
        let chosenSecond = originalSecond;
        for (const firstRotation of flowRotations.has(first.id) ? [flowRotations.get(first.id)!] : [0, 90, 180, 270]) {
          first.rotation = firstRotation;
          for (const secondRotation of flowRotations.has(second.id) ? [flowRotations.get(second.id)!] : [0, 90, 180, 270]) {
            second.rotation = secondRotation;
            if (!groupFits(groupById.get(first.id)!) || !groupFits(groupById.get(second.id)!)) continue;
            const candidate = score();
            if (candidate + 0.01 < best) {
              best = candidate;
              chosenFirst = firstRotation;
              chosenSecond = secondRotation;
              improved = true;
            }
          }
        }
        first.rotation = chosenFirst;
        second.rotation = chosenSecond;
      }
    }
    if (!improved) break;
  }
  const layout = positions();
  const rotations = new Map(components.map((item) => [item.id, item.rotation]));
  return { layout, rotations };
}

/** The turn (0 or 180) that makes each relay read from its inputs to its outputs, when the wiring says. */
export function relayFlowRotations(items: CircuitComponent[], wires: CircuitWire[]): Map<string, number> {
  const components = new Map(items.map((item) => [item.id, item]));
  const adjacency = new Map<string, { node: string; relayId?: string }[]>();
  const node = (endpoint: WireEndpoint): string => `${endpoint.id}:${endpoint.side}`;
  const connect = (a: string, b: string, relayId?: string): void => {
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a)!.push({ node: b, relayId });
    adjacency.get(b)!.push({ node: a, relayId });
  };
  for (const wire of wires) {
    const isNegative = (endpoint: WireEndpoint): boolean =>
      components.get(endpoint.id)?.type === 'battery' && endpoint.side === 'left';
    if (!components.has(wire.from.id) || !components.has(wire.to.id) ||
      isNegative(wire.from) || isNegative(wire.to)) continue;
    connect(node(wire.from), node(wire.to));
  }
  for (const item of items) {
    if (item.type === 'relay_spdt') {
      connect(`${item.id}:COM`, `${item.id}:NC`, item.id);
      connect(`${item.id}:COM`, `${item.id}:NO`, item.id);
    } 
  }
  const sources = items.flatMap((item) => item.type === 'battery' ? [`${item.id}:right`] :
    isSwitchLike(item.type) ? [`${item.id}:left`, `${item.id}:right`] : []);
  const sinks = items.filter((item) => item.type === 'lamp')
    .flatMap((item) => [`${item.id}:left`, `${item.id}:right`]);
  const distances = (starts: string[], excludedRelay: string): Map<string, number> => {
    const result = new Map(starts.map((start) => [start, 0]));
    const queue = [...result.keys()];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      for (const edge of adjacency.get(current) ?? []) {
        if (edge.relayId === excludedRelay || result.has(edge.node)) continue;
        result.set(edge.node, result.get(current)! + 1);
        queue.push(edge.node);
      }
    }
    return result;
  };
  const rotations = new Map<string, number>();
  for (const item of items) {
    if (item.type !== 'relay_spdt') continue;
    const inputs = distances(sources, item.id);
    const outputs = distances(sinks, item.id);
    const compare = (values: Map<string, number>): number => {
      const common = values.get(`${item.id}:COM`) ?? Infinity;
      const branches = Math.min(values.get(`${item.id}:NC`) ?? Infinity, values.get(`${item.id}:NO`) ?? Infinity);
      return common < branches ? 1 : common > branches ? -1 : 0;
    };
    const inputVote = compare(inputs);
    const outputVote = -compare(outputs);
    if (inputVote + outputVote > 0) rotations.set(item.id, 0);
    else if (inputVote + outputVote < 0) rotations.set(item.id, 180);
  }
  return rotations;
}

/** The relays whose coil wires are shorter with A1 and A2 swapped. `wires` are the visible ones. */
export function chooseCoilSwaps(items: CircuitComponent[], wires: CircuitWire[]): Set<string> {
  const swapped = new Set<string>();
  const components = new Map(items.map((item) => [item.id, item]));
  const relays = items.filter((item) => item.type === 'relay_spdt');
  const isCoil = (endpoint: WireEndpoint): boolean =>
    components.get(endpoint.id)?.type === 'relay_spdt' && (endpoint.side === 'A1' || endpoint.side === 'A2');
  const coilWires = wires.filter((wire) => isCoil(wire.from) || isCoil(wire.to));
  const pinFor = (item: CircuitComponent, side: TerminalSide): TerminalPin | undefined => {
    if (item.type === 'custom') return physicalPinOf(item, side);
    const pins = item.type !== 'relay_spdt'
      ? SIMPLE_PINS
      : swapped.has(item.id) ? SWAPPED_RELAY_PINS : RELAY_PINS;
    return pins.find((pin) => pin.side === side);
  };
  const cost = (wire: CircuitWire): number => {
    const from = components.get(wire.from.id);
    const to = components.get(wire.to.id);
    if (!from || !to) return 0;
    const fromPin = pinFor(from, wire.from.side);
    const toPin = pinFor(to, wire.to.side);
    if (!fromPin || !toPin) return 0;
    const start = positionForPin(from, fromPin);
    const end = positionForPin(to, toPin);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let penalty = 0;
    if (isCoil(wire.from)) {
      const direction = directionForPin(from, fromPin);
      penalty += Math.max(0, -dx * direction.x - dy * direction.y);
    }
    if (isCoil(wire.to)) {
      const direction = directionForPin(to, toPin);
      penalty += Math.max(0, dx * direction.x + dy * direction.y);
    }
    return Math.hypot(dx, dy) + penalty;
  };

  for (let pass = 0; pass <= relays.length * 2; pass++) {
    let changed = false;
    for (const relay of relays) {
      const incident = coilWires.filter((wire) => wire.from.id === relay.id || wire.to.id === relay.id);
      if (!incident.length) continue;
      const before = incident.reduce((sum, wire) => sum + cost(wire), 0);
      if (swapped.has(relay.id)) swapped.delete(relay.id);
      else swapped.add(relay.id);
      const after = incident.reduce((sum, wire) => sum + cost(wire), 0);
      if (after + 0.01 < before) changed = true;
      else if (swapped.has(relay.id)) swapped.delete(relay.id);
      else swapped.add(relay.id);
    }
    if (!changed) break;
  }

  return swapped;
}
