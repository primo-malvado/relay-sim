// Wire routing geometry: curves between terminals, detours around components, and the spatial
// indexes that keep both fast. Pure functions of the routing area and the wires already routed.
import { Bounds, Point, ROUTE_CELL, WireRoute } from './circuit';

/** What routing needs from the canvas: its size and the component bounds (fresh, or indexed per layout). */
export interface RoutingArea {
  width: number;
  height: number;
  index: () => { boxes: { id: string; box: Bounds }[]; cells: Map<number, number[]> };
  boxes: () => { id: string; box: Bounds }[];
}

// Other nets' segments (grown by the 3-unit proximity), indexed per set of routed wires.
const segmentIndexCache = new WeakMap<WireRoute[], { segments: { a: Point; b: Point }[]; cells: Map<number, number[]> }>();

export function addToCells(cells: Map<number, number[]>, box: Bounds, index: number): void {
  for (let x = Math.floor(box.left / ROUTE_CELL); x <= Math.floor(box.right / ROUTE_CELL); x++) {
    for (let y = Math.floor(box.top / ROUTE_CELL); y <= Math.floor(box.bottom / ROUTE_CELL); y++) {
      const key = x * 65536 + y;
      const entries = cells.get(key);
      if (entries) entries.push(index);
      else cells.set(key, [index]);
    }
  }
}

export function cellsNear(cells: Map<number, number[]>, a: Point, b: Point): Set<number> {
  const found = new Set<number>();
  for (let x = Math.floor(Math.min(a.x, b.x) / ROUTE_CELL); x <= Math.floor(Math.max(a.x, b.x) / ROUTE_CELL); x++) {
    for (let y = Math.floor(Math.min(a.y, b.y) / ROUTE_CELL); y <= Math.floor(Math.max(a.y, b.y) / ROUTE_CELL); y++) {
      for (const index of cells.get(x * 65536 + y) ?? []) found.add(index);
    }
  }
  return found;
}

export function segmentIndex(occupied: WireRoute[]): { segments: { a: Point; b: Point }[]; cells: Map<number, number[]> } {
  const cached = segmentIndexCache.get(occupied);
  if (cached) return cached;
  const segments = occupied.flatMap((route) => route.points.slice(1).map((point, index) =>
    ({ a: route.points[index], b: point })));
  const cells = new Map<number, number[]>();
  segments.forEach(({ a, b }, index) => addToCells(cells, {
    left: Math.min(a.x, b.x) - 3, right: Math.max(a.x, b.x) + 3, top: Math.min(a.y, b.y) - 3, bottom: Math.max(a.y, b.y) + 3,
  }, index));
  const index = { segments, cells };
  segmentIndexCache.set(occupied, index);
  return index;
}

export function directCurve(
  area: RoutingArea,
  start: Point,
  end: Point,
  fromDirection: Point,
  toDirection: Point,
  fromId: string,
  toId: string,
  occupied: WireRoute[],
): { path: string; points: Point[] } | null {
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const handle = Math.max(4, Math.min(180, distance * 0.42));
  const control1 = { x: start.x + fromDirection.x * handle, y: start.y + fromDirection.y * handle };
  const control2 = { x: end.x + toDirection.x * handle, y: end.y + toDirection.y * handle };
  const components = area.index();
  const segments = segmentIndex(occupied);
  const blocks = (a: Point, b: Point): boolean => {
    for (const index of cellsNear(components.cells, a, b)) {
      const { id, box } = components.boxes[index];
      const margin = id === fromId || id === toId ? -0.01 : 4;
      if (intersects(a, b, { left: box.left - margin, right: box.right + margin, top: box.top - margin, bottom: box.bottom + margin })) return true;
    }
    return false;
  };
  const nearOtherNet = (point: Point): boolean => {
    for (const index of cellsNear(segments.cells, point, point)) {
      const segment = segments.segments[index];
      if (closeToSegment(point, segment.a, segment.b)) return true;
    }
    return false;
  };
  const intersects = (a: Point, b: Point, box: Bounds): boolean => {
    let minimum = 0;
    let maximum = 1;
    for (const [origin, delta, low, high] of [
      [a.x, b.x - a.x, box.left, box.right],
      [a.y, b.y - a.y, box.top, box.bottom],
    ]) {
      if (delta === 0) {
        if (origin < low || origin > high) return false;
      } else {
        const first = (low - origin) / delta;
        const second = (high - origin) / delta;
        minimum = Math.max(minimum, Math.min(first, second));
        maximum = Math.min(maximum, Math.max(first, second));
        if (minimum > maximum) return false;
      }
    }
    return true;
  };
  const closeToSegment = (point: Point, a: Point, b: Point): boolean => {
    if (point.x < Math.min(a.x, b.x) - 3 || point.x > Math.max(a.x, b.x) + 3 ||
      point.y < Math.min(a.y, b.y) - 3 || point.y > Math.max(a.y, b.y) + 3) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0;
    return (point.x - a.x - t * dx) ** 2 + (point.y - a.y - t * dy) ** 2 < 9;
  };
  const steps = Math.max(12, Math.ceil((distance + 2 * handle) / 6));
  const width = area.width;
  const height = area.height;
  const points = [start];
  let previous = start;
  let overlap = 0;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const inverse = 1 - t;
    const point = {
      x: inverse ** 3 * start.x + 3 * inverse ** 2 * t * control1.x +
        3 * inverse * t ** 2 * control2.x + t ** 3 * end.x,
      y: inverse ** 3 * start.y + 3 * inverse ** 2 * t * control1.y +
        3 * inverse * t ** 2 * control2.y + t ** 3 * end.y,
    };
    if (point.x < 0 || point.x > width || point.y < 0 || point.y > height ||
      blocks(previous, point)) return null;
    overlap = nearOtherNet(point)
      ? overlap + Math.hypot(point.x - previous.x, point.y - previous.y)
      : 0;
    if (overlap > 15) return null;
    if (step === steps || step % Math.ceil(steps / 12) === 0) points.push(point);
    previous = point;
  }
  return {
    path: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
    points: start.x === end.x && start.x === control1.x && start.x === control2.x ||
      start.y === end.y && start.y === control1.y && start.y === control2.y
      ? [start, end] : points,
  };
}

export function curvedDetour(
  area: RoutingArea,
  points: Point[],
  fromDirection: Point,
  toDirection: Point,
  fromId: string,
  toId: string,
  occupied: WireRoute[],
): { path: string; points: Point[] } {
  const route = simplifyPath(points);
  const result = [route[0]];
  let path = `M ${route[0].x} ${route[0].y}`;
  let index = 0;
  const direction = (a: Point, b: Point): Point => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  };

  while (index < route.length - 1) {
    const outgoing = index === 0 ? fromDirection : direction(route[index], route[index + 1]);
    let advanced = false;
    for (let target = route.length - 1; target > index; target--) {
      const next = target === route.length - 1 ? toDirection : direction(route[target + 1], route[target]);
      const curve = directCurve(area, route[index], route[target], outgoing, next, fromId, toId, occupied);
      if (!curve) continue;
      path += curve.path.slice(curve.path.indexOf(' C '));
      result.push(...curve.points.slice(1));
      index = target;
      advanced = true;
      break;
    }
    if (!advanced) {
      const remainder = route.slice(index);
      const fallback = bezierPath(remainder);
      path += fallback.slice(fallback.indexOf(' L '));
      result.push(...remainder.slice(1));
      break;
    }
  }
  return { path, points: result };
}

export function routeAroundComponents(
  routing: RoutingArea,
  start: Point,
  end: Point,
  fromDirection: Point,
  toDirection: Point,
  fromId: string,
  toId: string,
  occupied: WireRoute[],
  margin: number,
): Point[] | null {
  const clearance = 10;
  const maxExpansions = 200000;
  // The route stays inside the terminals' bounding box grown by the margin.
  const area = {
    left: Math.max(0, Math.min(start.x, end.x) - margin), right: Math.min(routing.width, Math.max(start.x, end.x) + margin),
    top: Math.max(0, Math.min(start.y, end.y) - margin), bottom: Math.min(routing.height, Math.max(start.y, end.y) + margin),
  };
  const overlapsArea = (box: Bounds): boolean =>
    box.right >= area.left && box.left <= area.right && box.bottom >= area.top && box.top <= area.bottom;
  const obstacles = routing.boxes().map(({ id, box: bounds }) => {
    return {
      id,
      left: bounds.left - clearance, right: bounds.right + clearance,
      top: bounds.top - clearance, bottom: bounds.bottom + clearance,
    };
  }).filter(overlapsArea);
  const from = { x: start.x + fromDirection.x * clearance, y: start.y + fromDirection.y * clearance };
  const to = { x: end.x + toDirection.x * clearance, y: end.y + toDirection.y * clearance };
  const crosses = (a: Point, b: Point, box: Bounds): boolean => a.x === b.x
    ? a.x > box.left && a.x < box.right && Math.max(a.y, b.y) > box.top && Math.min(a.y, b.y) < box.bottom
    : a.y > box.top && a.y < box.bottom && Math.max(a.x, b.x) > box.left && Math.min(a.x, b.x) < box.right;

  if (obstacles.some((box) => (box.id !== fromId && crosses(start, from, box)) ||
    (box.id !== toId && crosses(end, to, box)))) return null;

  const xs = [...new Set([area.left, area.right, from.x, to.x, (from.x + to.x) / 2,
    ...obstacles.flatMap((box) => [box.left - 12, box.left, box.right, box.right + 12])])]
    .filter((x) => x >= area.left && x <= area.right || x === from.x || x === to.x).sort((a, b) => a - b);
  const ys = [...new Set([area.top, area.bottom, from.y, to.y, (from.y + to.y) / 2,
    ...obstacles.flatMap((box) => [box.top - 12, box.top, box.bottom, box.bottom + 12])])]
    .filter((y) => y >= area.top && y <= area.bottom || y === from.y || y === to.y).sort((a, b) => a - b);
  // Grid edges crossed by a component, marked once: edge (i, j) -> (i + 1, j) in blockedRight,
  // (i, j) -> (i, j + 1) in blockedDown.
  const firstAbove = (values: number[], limit: number): number => {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (values[middle] > limit) high = middle;
      else low = middle + 1;
    }
    return low;
  };
  const blockedRight = new Uint8Array(xs.length * ys.length);
  const blockedDown = new Uint8Array(xs.length * ys.length);
  for (const box of obstacles) {
    const firstX = firstAbove(xs, box.left);
    const firstY = firstAbove(ys, box.top);
    for (let j = firstY; j < ys.length && ys[j] < box.bottom; j++) {
      for (let i = Math.max(0, firstX - 1); i < xs.length - 1 && xs[i] < box.right; i++) blockedRight[j * xs.length + i] = 1;
    }
    for (let i = firstX; i < xs.length && xs[i] < box.right; i++) {
      for (let j = Math.max(0, firstY - 1); j < ys.length - 1 && ys[j] < box.bottom; j++) blockedDown[j * xs.length + i] = 1;
    }
  }
  // Other nets' straight segments, grouped by their line: overlapping one costs twice its
  // shared length, crossing one costs 15.
  const horizontal = new Map<number, Array<[number, number]>>();
  const vertical = new Map<number, Array<[number, number]>>();
  const crossingVertical: Array<[number, number, number]> = [];
  const crossingHorizontal: Array<[number, number, number]> = [];
  for (const route of occupied) {
    for (let index = 1; index < route.points.length; index++) {
      const a = route.points[index - 1];
      const b = route.points[index];
      if (a.x === b.x && a.y === b.y) continue;
      const left = Math.min(a.x, b.x);
      const right = Math.max(a.x, b.x);
      const top = Math.min(a.y, b.y);
      const bottom = Math.max(a.y, b.y);
      if (!overlapsArea({ left, right, top, bottom })) continue;
      if (a.y === b.y) {
        if (!horizontal.has(a.y)) horizontal.set(a.y, []);
        horizontal.get(a.y)!.push([left, right]);
        crossingHorizontal.push([a.y, left, right]);
      } else if (a.x === b.x) {
        if (!vertical.has(a.x)) vertical.set(a.x, []);
        vertical.get(a.x)!.push([top, bottom]);
        crossingVertical.push([a.x, top, bottom]);
      }
    }
  }
  crossingVertical.sort((first, second) => first[0] - second[0]);
  crossingHorizontal.sort((first, second) => first[0] - second[0]);
  const firstLine = (lines: Array<[number, number, number]>, limit: number): number => {
    let low = 0;
    let high = lines.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (lines[middle][0] > limit) high = middle;
      else low = middle + 1;
    }
    return low;
  };
  const congestion = (a: Point, b: Point): number => {
    let penalty = 0;
    const along = a.y === b.y;
    const position = along ? a.y : a.x;
    const low = along ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const high = along ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    for (const [first, last] of (along ? horizontal : vertical).get(position) ?? []) {
      penalty += Math.max(0, Math.min(high, last) - Math.max(low, first)) * 2;
    }
    const lines = along ? crossingVertical : crossingHorizontal;
    for (let index = firstLine(lines, low); index < lines.length && lines[index][0] < high; index++) {
      if (position > lines[index][1] && position < lines[index][2]) penalty += 15;
    }
    return penalty;
  };
  const directions = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  const directionIndex = (direction: Point): number =>
    directions.findIndex((entry) => entry.x === direction.x && entry.y === direction.y);
  const stateId = (x: number, y: number, direction: number): number => ((y * xs.length + x) * 4) + direction;
  const startX = xs.indexOf(from.x);
  const startY = ys.indexOf(from.y);
  const endX = xs.indexOf(to.x);
  const endY = ys.indexOf(to.y);
  const initial = stateId(startX, startY, directionIndex(fromDirection));
  const costs = new Float64Array(xs.length * ys.length * 4).fill(Infinity);
  const previous = new Int32Array(xs.length * ys.length * 4).fill(-1);
  costs[initial] = 0;
  const queue: Array<{ id: number; score: number; cost: number }> = [];
  const push = (entry: { id: number; score: number; cost: number }): void => {
    queue.push(entry);
    let index = queue.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (queue[parent].score <= entry.score) break;
      queue[index] = queue[parent];
      index = parent;
    }
    queue[index] = entry;
  };
  const pop = (): { id: number; score: number; cost: number } | undefined => {
    const first = queue[0];
    const last = queue.pop();
    if (!last || !queue.length) return first;
    let index = 0;
    while (index * 2 + 1 < queue.length) {
      let child = index * 2 + 1;
      if (child + 1 < queue.length && queue[child + 1].score < queue[child].score) child++;
      if (queue[child].score >= last.score) break;
      queue[index] = queue[child];
      index = child;
    }
    queue[index] = last;
    return first;
  };
  const heuristic = (x: number, y: number): number => Math.abs(xs[x] - to.x) + Math.abs(ys[y] - to.y);
  push({ id: initial, score: heuristic(startX, startY), cost: 0 });
  let finish: number | undefined;
  let expansions = 0;

  while (queue.length) {
    if (++expansions > maxExpansions) return null;
    const current = pop()!;
    if (current.cost !== costs[current.id]) continue;
    const direction = current.id % 4;
    const node = Math.floor(current.id / 4);
    const x = node % xs.length;
    const y = Math.floor(node / xs.length);
    if (x === endX && y === endY && direction !== directionIndex(toDirection)) {
      finish = current.id;
      break;
    }
    for (let nextDirection = 0; nextDirection < directions.length; nextDirection++) {
      if ((direction + 2) % 4 === nextDirection) continue;
      const step = directions[nextDirection];
      const nx = x + step.x;
      const ny = y + step.y;
      if (nx < 0 || nx >= xs.length || ny < 0 || ny >= ys.length) continue;
      if (step.y === 0 ? blockedRight[y * xs.length + Math.min(x, nx)] : blockedDown[Math.min(y, ny) * xs.length + x]) continue;
      const a = { x: xs[x], y: ys[y] };
      const b = { x: xs[nx], y: ys[ny] };
      const cost = current.cost + Math.abs(b.x - a.x) + Math.abs(b.y - a.y) +
        (direction === nextDirection ? 0 : 20) + congestion(a, b);
      const id = stateId(nx, ny, nextDirection);
      if (cost >= costs[id]) continue;
      costs[id] = cost;
      previous[id] = current.id;
      push({ id, cost, score: cost + heuristic(nx, ny) });
    }
  }

  if (finish === undefined) return null;
  const points: Point[] = [];
  for (let id = finish; id >= 0; id = previous[id]) {
    const node = Math.floor(id / 4);
    points.push({ x: xs[node % xs.length], y: ys[Math.floor(node / xs.length)] });
  }
  return [start, ...points.reverse(), end];
}

export function simplifyPath(points: Point[]): Point[] {
  const distinct = points.filter((point, index) =>
    index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y,
  );
  return distinct.filter((point, index) => {
    if (index === 0 || index === distinct.length - 1) return true;
    const previous = distinct[index - 1];
    const next = distinct[index + 1];
    return !((previous.x === point.x && point.x === next.x) || (previous.y === point.y && point.y === next.y));
  });
}

export function bezierPath(points: Point[]): string {
  const simplified = simplifyPath(points);
  if (simplified.length < 2) return `M ${simplified[0]?.x ?? 0} ${simplified[0]?.y ?? 0}`;
  let path = `M ${simplified[0].x} ${simplified[0].y}`;

  for (let index = 1; index < simplified.length - 1; index++) {
    const previous = simplified[index - 1];
    const current = simplified[index];
    const next = simplified[index + 1];
    const incomingLength = Math.hypot(current.x - previous.x, current.y - previous.y);
    const outgoingLength = Math.hypot(next.x - current.x, next.y - current.y);
    const radius = Math.min(28, incomingLength / 2, outgoingLength / 2);
    const incoming = { x: (current.x - previous.x) / incomingLength, y: (current.y - previous.y) / incomingLength };
    const outgoing = { x: (next.x - current.x) / outgoingLength, y: (next.y - current.y) / outgoingLength };
    const before = { x: current.x - incoming.x * radius, y: current.y - incoming.y * radius };
    const after = { x: current.x + outgoing.x * radius, y: current.y + outgoing.y * radius };
    const handle = radius * 4 * (Math.SQRT2 - 1) / 3;
    const control1 = { x: before.x + incoming.x * handle, y: before.y + incoming.y * handle };
    const control2 = { x: after.x - outgoing.x * handle, y: after.y - outgoing.y * handle };
    path += ` L ${before.x} ${before.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${after.x} ${after.y}`;
  }

  const last = simplified[simplified.length - 1];
  return `${path} L ${last.x} ${last.y}`;
}
