// Wire routes for the canvas: cached per layout, computed a slice at a time so a large circuit stays
// responsive, and drawn as plain curves while a slow circuit is being dragged.
import { Bounds, CircuitComponent, CircuitWire, Point, RELAY_WIDTH, ROUTE_BUDGET_MS, TerminalPin, TerminalSide, WireEndpoint, WireRoute } from './circuit';
import { componentBounds, directionForPin, pinOnLeft, positionForPin } from './geometry';
import { addToCells, curvedDetour, directCurve, RoutingArea, routeAroundComponents } from './wire-routing';

export interface WireRouterHost {
  components: () => CircuitComponent[];
  wires: () => CircuitWire[];
  size: () => { width: number; height: number };
  /** Wires drawn as markers instead of lines are not routed. */
  hidden: (wire: CircuitWire) => boolean;
  physicalPin: (item: CircuitComponent, side: TerminalSide) => TerminalPin | undefined;
  /** The component being dragged, if any. */
  dragged: () => CircuitComponent | undefined;
  /** Draw again: routes left for later are ready. */
  redraw: () => void;
}

export class WireRouter {
  private routeLayout: unknown[] = [];
  private readonly routeCache = new Map<string, WireRoute>();
  private slowRouting = false;
  private routingTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly host: WireRouterHost) {}

  /** Change detection starts: the layout is compared once, here, instead of for every wire. */
  beginCheck(): void {
    this.routeLayoutChecked = false;
    if (this.routeLayoutChanged()) this.routeCache.clear();
    this.routeLayoutChecked = true;
  }

  endCheck(): void {
    this.routeLayoutChecked = false;
  }

  dispose(): void {
    if (this.routingTimer !== undefined) clearTimeout(this.routingTimer);
  }

  private component(id: string): CircuitComponent | undefined {
    return this.host.components().find((item) => item.id === id);
  }

  route(wire: CircuitWire): { path: string; blocked: boolean } {
    if (this.host.hidden(wire)) return { path: '', blocked: false };
    // In circuits whose routing is slow, a drag only redraws the dragged component's wires, as plain
    // curves; every wire is routed again once the component is dropped.
    const dragged = this.host.dragged();
    if (dragged && this.routeCache.size && this.slowRouting) {
      if (wire.from.id === dragged.id || wire.to.id === dragged.id) return { path: this.plainCurve(wire), blocked: false };
      const kept = this.routeCache.get(wire.id);
      if (kept) return kept;
    }
    // during change detection the layout cannot change, so it is compared once per pass (ngDoCheck)
    if (!this.routeLayoutChecked && this.routeLayoutChanged()) this.routeCache.clear();
    const cached = this.routeCache.get(wire.id);
    if (cached) return cached;
    if (this.routingTimer !== undefined) return { path: this.plainCurve(wire), blocked: false };
    // Routes are computed in order, at most ROUTE_BUDGET_MS per call; the rest continue after the
    // next paint, so a large circuit stays responsive. Wires not routed yet are drawn as plain curves.
    const routingStarted = performance.now();
    const routingFromScratch = this.routeCache.size === 0;
    let unfinished = false;
    const area = this.routingArea();

    const parents = new Map<string, string>();
    const root = (key: string): string => {
      let current = key;
      while (parents.has(current)) current = parents.get(current)!;
      return current;
    };
    const endpointKey = (endpoint: WireEndpoint): string => `${endpoint.id}:${endpoint.side}`;
    this.host.wires().forEach((item) => {
      const a = root(endpointKey(item.from));
      const b = root(endpointKey(item.to));
      if (a !== b) parents.set(a, b);
    });

    for (const item of this.host.wires()) {
      if (this.routeCache.has(item.id)) continue;
      if (this.host.hidden(item)) continue;
      if (performance.now() - routingStarted > ROUTE_BUDGET_MS) {
        unfinished = true;
        break;
      }
      const from = this.component(item.from.id);
      const to = this.component(item.to.id);
      if (!from || !to) {
        this.routeCache.set(item.id, { path: '', blocked: true, points: [], net: '' });
        continue;
      }
      const net = root(endpointKey(item.from));
      const occupied = [...this.routeCache.values()].filter((route) => route.net !== net && !route.blocked);
      const start = this.pinExit(from, item.from.side);
      const end = this.pinExit(to, item.to.side);
      const fromDirection = this.pinDirection(from, item.from.side);
      const toDirection = this.pinDirection(to, item.to.side);
      const leads = (route: { path: string }) => ({ path: this.withLeads(route.path, from, item.from.side, to, item.to.side) });
      const curve = directCurve(area, start, end, fromDirection, toDirection, from.id, to.id, occupied);
      if (curve) {
        this.routeCache.set(item.id, { ...curve, ...leads(curve), blocked: false, net });
        continue;
      }
      // Search near the terminals first; the bounded search keeps large circuits responsive.
      const points = routeAroundComponents(area, start, end, fromDirection, toDirection, from.id, to.id, occupied, 300) ??
        routeAroundComponents(area, start, end, fromDirection, toDirection, from.id, to.id, occupied, 1200);
      const detour = points && curvedDetour(area, points, fromDirection, toDirection, from.id, to.id, occupied);
      this.routeCache.set(item.id, detour
        ? { ...detour, ...leads(detour), blocked: false, net }
        : { ...leads({ path: `M ${start.x} ${start.y} L ${end.x} ${end.y}` }), blocked: true, points: [], net });
    }
    if (unfinished) {
      this.slowRouting = true;
      this.scheduleRouting();
    } else if (routingFromScratch) {
      this.slowRouting = false;
    }
    return this.routeCache.get(wire.id) ?? (unfinished ? { path: this.plainCurve(wire), blocked: false } : { path: '', blocked: true });
  }
  private scheduleRouting(): void {
    if (this.routingTimer !== undefined) return;
    this.routingTimer = setTimeout(() => {
      this.routingTimer = undefined;
      this.host.redraw();
    });
  }
  private plainCurve(wire: CircuitWire): string {
    const from = this.component(wire.from.id);
    const to = this.component(wire.to.id);
    if (!from || !to) return '';
    const start = this.pinExit(from, wire.from.side);
    const end = this.pinExit(to, wire.to.side);
    const fromDirection = this.pinDirection(from, wire.from.side);
    const toDirection = this.pinDirection(to, wire.to.side);
    const handle = Math.max(4, Math.min(180, Math.hypot(end.x - start.x, end.y - start.y) * 0.42));
    return this.withLeads(`M ${start.x} ${start.y} C ${start.x + fromDirection.x * handle} ${start.y + fromDirection.y * handle}, ` +
      `${end.x + toDirection.x * handle} ${end.y + toDirection.y * handle}, ${end.x} ${end.y}`, from, wire.from.side, to, wire.to.side);
  }
  // A relay pin is a hole inside the body: its wire runs straight to the nearer side edge (the exit),
  // and is routed from there, so routing never starts inside a component.
  private pinExit(item: CircuitComponent, side: TerminalSide): Point {
    const pin = this.host.physicalPin(item, side);
    if (item.type !== 'relay_spdt' || !pin) return positionForPin(item, pin);
    return positionForPin(item, { ...pin, x: pinOnLeft(item, pin) ? 0 : RELAY_WIDTH });
  }

  // Joins the hole to the exit at both ends of a path that runs from exit to exit.
  private withLeads(path: string, from: CircuitComponent, fromSide: TerminalSide, to: CircuitComponent, toSide: TerminalSide): string {
    if (from.type !== 'relay_spdt' && to.type !== 'relay_spdt') return path;
    const start = this.pinPosition(from, fromSide);
    const end = this.pinPosition(to, toSide);
    const exit = this.pinExit(to, toSide);
    const head = from.type === 'relay_spdt' ? `M ${start.x} ${start.y} L ${path.slice(2)}` : path;
    return exit.x === end.x && exit.y === end.y ? head : `${head} L ${end.x} ${end.y}`;
  }

  pinPosition(item: CircuitComponent, side: TerminalSide): Point {
    return positionForPin(item, this.host.physicalPin(item, side));
  }
  pinDirection(item: CircuitComponent, side: TerminalSide): Point {
    return directionForPin(item, this.host.physicalPin(item, side));
  }
  // Compares the fields that affect wire routes with the last routed layout, without building
  // strings: this runs for every wire on every change detection.
  // True while the template is being checked, once ngDoCheck has compared the layout.
  private routeLayoutChecked = false;

  private routeLayoutChanged(): boolean {
    const previous = this.routeLayout;
    let index = 0;
    let changed = previous.length !== 2 + this.host.components().length * 7 + this.host.wires().length * 5;
    const same = (value: unknown): void => {
      if (!changed && previous[index] !== value) changed = true;
      index++;
    };
    same(this.host.components().length);
    same(this.host.wires().length);
    for (const item of this.host.components()) {
      same(item.id); same(item.type); same(item.x); same(item.y); same(item.rotation);
      same(item.custom); same(item.custom?.ports.length);
    }
    for (const item of this.host.wires()) {
      same(item.id); same(item.from.id); same(item.from.side); same(item.to.id); same(item.to.side);
    }
    if (!changed) return false;
    this.routeLayout = [this.host.components().length, this.host.wires().length,
      ...this.host.components().flatMap((item) => [item.id, item.type, item.x, item.y, item.rotation, item.custom, item.custom?.ports.length]),
      ...this.host.wires().flatMap((item) => [item.id, item.from.id, item.from.side, item.to.id, item.to.side])];
    return true;
  }
  // Spatial index of component bounds for directCurve (grown by the largest margin used), per layout.
  private componentIndexCache: { layout: unknown[]; boxes: { id: string; box: Bounds }[]; cells: Map<number, number[]> } | null = null;

  private routingArea(): RoutingArea {
    return {
      ...this.host.size(), index: () => this.componentIndex(),
      boxes: () => this.host.components().map((item) => ({ id: item.id, box: componentBounds(item) })),
    };
  }
  private componentIndex(): { boxes: { id: string; box: Bounds }[]; cells: Map<number, number[]> } {
    if (this.componentIndexCache?.layout === this.routeLayout) return this.componentIndexCache;
    const boxes = this.host.components().map((item) => ({ id: item.id, box: componentBounds(item) }));
    const cells = new Map<number, number[]>();
    boxes.forEach(({ box }, index) => addToCells(cells,
      { left: box.left - 4, right: box.right + 4, top: box.top - 4, bottom: box.bottom + 4 }, index));
    this.componentIndexCache = { layout: this.routeLayout, boxes, cells };
    return this.componentIndexCache;
  }}
