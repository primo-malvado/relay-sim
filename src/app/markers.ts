// Wires drawn as markers instead of lines: a wire to the battery or to a V-/V+ supply shows the
// polarity at its ends, and a wire from a powered Input marker shows the marker's name.
import { CircuitComponent, CircuitWire, CustomDefinition, InputConnection, NO_INPUT_CONNECTIONS, NO_POWER_CONNECTIONS, PowerConnection, TerminalSide } from './circuit';
import { customPins, groupForMember, RELAY_PINS, SIMPLE_PINS } from './custom-pins';
import { pinsOf } from './geometry';

export class MarkerConnections {
  constructor(private readonly circuit: { readonly components: CircuitComponent[]; readonly wires: CircuitWire[] }) {}

  private component(id: string): CircuitComponent | undefined {
    return this.circuit.components.find((item) => item.id === id);
  }

  powerConnection(wire: CircuitWire): PowerConnection | undefined {
    const from = this.component(wire.from.id);
    const to = this.component(wire.to.id);
    if (!from || !to || (from.type === 'battery') === (to.type === 'battery')) return undefined;
    const source = from.type === 'battery' ? from : to;
    const target = from.type === 'battery' ? to : from;
    const sourceEndpoint = from.type === 'battery' ? wire.from : wire.to;
    const endpoint = from.type === 'battery' ? wire.to : wire.from;
    if ((sourceEndpoint.side !== 'left' && sourceEndpoint.side !== 'right') ||
      !(target.type === 'custom' ? pinsOf(target) : target.type === 'relay_spdt' ? RELAY_PINS : SIMPLE_PINS)
        .some((pin) => pin.side === endpoint.side)) return undefined;
    return {
      wire,
      source,
      endpoint,
      polarity: sourceEndpoint.side === 'right' ? '+' : '-',
    };
  }

  /** '-' or '+' when the terminal is a V- or V+ supply: a component's input or an Input marker. */
  private supplyPolarity(item: CircuitComponent | undefined, side: string): '+' | '-' | undefined {
    const name = item?.type === 'input' ? item.label.trim().toUpperCase()
      : item?.type === 'custom' && item.custom
        ? customPins(item.custom).find((pin) => pin.side === side)?.name.trim().toUpperCase()
        : undefined;
    return name === 'V-' ? '-' : name === 'V+' ? '+' : undefined;
  }

  // A wire to a V- or V+ supply (a component's input or an Input marker) is not drawn: like a wire to
  // the battery, the ends show the polarity instead; the battery and the V-/V+ marker, whose label
  // already says it, show none.
  private supplyConnections(wire: CircuitWire): { connection?: PowerConnection; markers: PowerConnection[] } {
    const from = this.component(wire.from.id);
    const to = this.component(wire.to.id);
    if (!from || !to) return { markers: [] };
    const polarity = this.supplyPolarity(from, wire.from.side) ?? this.supplyPolarity(to, wire.to.side);
    if (!polarity) return { markers: [] };
    const ends = [{ item: from, endpoint: wire.from, other: to }, { item: to, endpoint: wire.to, other: from }]
      .map((end) => ({ ...end, connection: { wire, source: end.other, endpoint: end.endpoint, polarity } }));
    const markers = ends.filter((end) => end.item.type !== 'battery' &&
      !(end.item.type === 'input' && this.supplyPolarity(end.item, end.endpoint.side)));
    return { connection: (markers[0] ?? ends[0]).connection, markers: markers.map((end) => end.connection) };
  }

  // Battery connections, indexed per terminal: the template asks for them for every terminal on
  // every change detection. Rebuilt when the wires, the components or their definitions change.
  private powerIndexCache: {
    wires: CircuitWire[]; components: CircuitComponent[]; customs: (CustomDefinition | undefined)[]; labels: string[];
    byWire: Map<CircuitWire, PowerConnection | undefined>; byTerminal: Map<string, PowerConnection[]>;
  } | null = null;

  powerIndex(): { byWire: Map<CircuitWire, PowerConnection | undefined>; byTerminal: Map<string, PowerConnection[]> } {
    const cached = this.powerIndexCache;
    if (cached && cached.wires === this.circuit.wires && cached.components === this.circuit.components &&
        cached.customs.every((custom, index) => this.circuit.components[index].custom === custom) &&
        cached.labels.every((label, index) => this.circuit.components[index].label === label)) return cached;
    const byWire = new Map<CircuitWire, PowerConnection | undefined>();
    const byTerminal = new Map<string, PowerConnection[]>();
    for (const wire of this.circuit.wires) {
      const battery = this.powerConnection(wire);
      const supply = battery ? { connection: battery, markers: [battery] } : this.supplyConnections(wire);
      byWire.set(wire, supply.connection);
      for (const entry of supply.markers) {
        const key = `${entry.endpoint.id}\u0000${entry.endpoint.side}`;
        const list = byTerminal.get(key);
        if (list) list.push(entry);
        else byTerminal.set(key, [entry]);
      }
    }
    this.powerIndexCache = {
      wires: this.circuit.wires, components: this.circuit.components, customs: this.circuit.components.map((item) => item.custom),
      labels: this.circuit.components.map((item) => item.label), byWire, byTerminal,
    };
    return this.powerIndexCache;
  }

  private cachedPowerConnection(wire: CircuitWire): PowerConnection | undefined {
    const index = this.powerIndex();
    return index.byWire.has(wire) ? index.byWire.get(wire) : this.powerConnection(wire);
  }

  powerConnections(item: CircuitComponent, side: TerminalSide): PowerConnection[] {
    return this.powerIndex().byTerminal.get(`${item.id}\u0000${side}`) ?? NO_POWER_CONNECTIONS;
  }

  inputConnection(wire: CircuitWire): InputConnection | undefined {
    const from = this.component(wire.from.id);
    const to = this.component(wire.to.id);
    if (!from || !to || from.id === to.id || from.type === 'battery' || to.type === 'battery') return undefined;
    if (groupForMember(from.custom, wire.from.side) || groupForMember(to.custom, wire.to.side)) return undefined;
    // a wire to a V-/V+ supply shows its polarity instead
    if (this.cachedPowerConnection(wire)) return undefined;
    const connectedToBattery = (item: CircuitComponent): boolean =>
      item.type === 'input' && this.circuit.wires.some((candidate) =>
        (candidate.from.id === item.id || candidate.to.id === item.id) &&
        this.cachedPowerConnection(candidate)?.endpoint.id === item.id);
    const fromInput = connectedToBattery(from);
    const toInput = connectedToBattery(to);
    if (!fromInput && !toInput) return undefined;
    const sourceIsFrom = fromInput && (!toInput || from.id < to.id);
    return {
      wire,
      source: sourceIsFrom ? from : to,
      endpoint: sourceIsFrom ? wire.to : wire.from,
    };
  }

  // Input-marker connections, indexed like the battery connections: the template asks for them for
  // every terminal and every wire on every change detection.
  private inputIndexCache: {
    power: ReturnType<MarkerConnections['powerIndex']>; wires: CircuitWire[]; count: number;
    byWire: Map<CircuitWire, InputConnection | undefined>; byTerminal: Map<string, InputConnection[]>;
  } | null = null;

  private inputIndex(): { byWire: Map<CircuitWire, InputConnection | undefined>; byTerminal: Map<string, InputConnection[]> } {
    const power = this.powerIndex();
    const cached = this.inputIndexCache;
    if (cached && cached.power === power && cached.wires === this.circuit.wires && cached.count === this.circuit.wires.length) return cached;
    const byWire = new Map<CircuitWire, InputConnection | undefined>();
    const byTerminal = new Map<string, InputConnection[]>();
    for (const wire of this.circuit.wires) {
      const connection = this.inputConnection(wire);
      byWire.set(wire, connection);
      if (!connection) continue;
      const key = `${connection.endpoint.id}\u0000${connection.endpoint.side}`;
      const list = byTerminal.get(key);
      if (list) list.push(connection);
      else byTerminal.set(key, [connection]);
    }
    this.inputIndexCache = { power, wires: this.circuit.wires, count: this.circuit.wires.length, byWire, byTerminal };
    return this.inputIndexCache;
  }

  inputConnections(item: CircuitComponent, side: TerminalSide): InputConnection[] {
    return this.inputIndex().byTerminal.get(`${item.id}\u0000${side}`) ?? NO_INPUT_CONNECTIONS;
  }

  hiddenConnection(wire: CircuitWire): boolean {
    if (this.cachedPowerConnection(wire)) return true;
    const index = this.inputIndex();
    return !!(index.byWire.has(wire) ? index.byWire.get(wire) : this.inputConnection(wire));
  }
}
