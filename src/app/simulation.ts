// The simulation: custom components expanded into their insides, the static network of nets, and
// which loads are powered once the closed contacts and switches join those nets.
import { CircuitComponent, CircuitEdge, CircuitWire, ComponentType, SimulationNetwork } from './circuit';
import { customPins } from './custom-pins';

/**
 * Expands custom components into their insides for the simulation. The inside items are kept in
 * `internalItems` across runs (they hold the inner relays' state); the ones no longer in the circuit
 * are removed from it and returned as `dropped`.
 */
export function expandCircuit(components: CircuitComponent[], circuitWires: CircuitWire[], internalItems: Map<string, CircuitComponent>): {
  items: CircuitComponent[]; wires: CircuitWire[]; bridges: CircuitEdge[]; scopes: Map<string, string>; dropped: string[];
} {
  const items = [...components];
  const wires = [...circuitWires];
  const bridges: CircuitEdge[] = [];
  const scopes = new Map(components.map((item) => [item.id, '']));
  const active = new Set<string>();
  let prefix = '\u0000custom:';
  while (components.some((item) => item.id.startsWith(prefix))) prefix += ':';

  const expand = (parent: CircuitComponent, path: string[]): void => {
    const definition = parent.custom;
    if (parent.type !== 'custom' || !definition) return;
    const scope = JSON.stringify(path);
    const ids = new Map<string, string>();
    for (const source of definition.components) {
      const id = prefix + JSON.stringify([...path, source.id]);
      ids.set(source.id, id);
      active.add(id);
      let item = internalItems.get(id);
      if (!item) {
        item = { ...structuredClone(source), id, energized: false };
        internalItems.set(id, item);
      }
      items.push(item);
      scopes.set(id, scope);
    }
    for (const wire of definition.wires) {
      const from = ids.get(wire.from.id);
      const to = ids.get(wire.to.id);
      if (from && to) wires.push({ ...wire, energized: false, from: { ...wire.from, id: from }, to: { ...wire.to, id: to } });
    }
    for (const port of definition.ports) {
      const id = ids.get(port.endpoint.id);
      if (id) bridges.push({ a: `${parent.id}:${port.id}`, b: `${id}:${port.endpoint.side}` });
    }
    for (const source of definition.components) {
      const id = ids.get(source.id);
      const child = id ? internalItems.get(id) : undefined;
      if (child) expand(child, [...path, source.id]);
    }
  };
  for (const item of components) expand(item, [item.id]);
  const dropped: string[] = [];
  for (const id of internalItems.keys()) {
    if (!active.has(id)) {
      dropped.push(id);
      internalItems.delete(id);
    }
  }
  return { items, wires, bridges, scopes, dropped };
}

/**
 * What does not change while the circuit runs (wires, the terminals of composite components joined to
 * their insides, markers, which always conduct), solved once per expanded graph: every terminal maps to
 * a static net, numbered from 0. solveNetwork then only joins the nets that the relay contacts and the
 * switches connect at that moment, by number instead of by terminal name.
 */
export function buildNetwork(items: CircuitComponent[], simulationWires: CircuitWire[], bridges: CircuitEdge[], scopes: Map<string, string>): SimulationNetwork {
  const terminals = new Map<string, number>();
  const parents: number[] = [];
  const terminal = (key: string): number => {
    let id = terminals.get(key);
    if (id === undefined) {
      id = parents.length;
      terminals.set(key, id);
      parents.push(id);
    }
    return id;
  };
  const root = (id: number): number => {
    while (parents[id] !== id) {
      parents[id] = parents[parents[id]];
      id = parents[id];
    }
    return id;
  };
  const join = (a: number, b: number): void => {
    a = root(a);
    b = root(b);
    if (a !== b) parents[b] = a;
  };

  const byId = new Map(items.map((item) => [item.id, item]));
  const wires: { wire: CircuitWire; terminal: number }[] = [];
  for (const wire of simulationWires) {
    const from = byId.get(wire.from.id);
    const to = byId.get(wire.to.id);
    const fromPin = from?.custom && customPins(from.custom).find((pin) => pin.side === wire.from.side);
    const toPin = to?.custom && customPins(to.custom).find((pin) => pin.side === wire.to.side);
    const pairs = fromPin && toPin && fromPin.ports.length > 1 && toPin.ports.length > 1
      ? fromPin.ports.map((port, index) => [`${wire.from.id}:${port.id}`, `${wire.to.id}:${toPin.ports[index].id}`])
      : [[`${wire.from.id}:${wire.from.side}`, `${wire.to.id}:${wire.to.side}`]];
    for (const [a, b] of pairs) {
      const first = terminal(a);
      join(first, terminal(b));
      wires.push({ wire, terminal: first });
    }
  }
  for (const bridge of bridges) join(terminal(bridge.a), terminal(bridge.b));

  const conductingTypes = new Set<ComponentType>(['fuse', 'input', 'output']);
  const batteries = items.filter((item) => item.type === 'battery' &&
    items.find((other) => other.type === 'battery' && scopes.get(other.id) === scopes.get(item.id)) === item)
    .map((item) => ({ item, positive: terminal(`${item.id}:right`), negative: terminal(`${item.id}:left`) }));
  const contacts: { item: CircuitComponent; com: number; no: number; nc: number }[] = [];
  const switches: { a: number; b: number; closed: () => boolean }[] = [];
  const coils: { item: CircuitComponent; a: number; b: number }[] = [];
  const lamps: { item: CircuitComponent; a: number; b: number }[] = [];
  for (const item of items) {
    const pins = (a: string, b: string) => ({ item, a: terminal(`${item.id}:${a}`), b: terminal(`${item.id}:${b}`) });
    if (item.type === 'relay_spdt') {
      contacts.push({ item, com: terminal(`${item.id}:COM`), no: terminal(`${item.id}:NO`), nc: terminal(`${item.id}:NC`) });
      coils.push(pins('A1', 'A2'));
    } else if (item.type === 'relay') {
      coils.push(pins('left', 'right'));
    } else if (item.type === 'lamp') {
      lamps.push(pins('left', 'right'));
    } else if (item.type === 'switch' || item.type === 'push_button_no' || item.type === 'clock') {
      switches.push({ ...pins('left', 'right'), closed: () => item.on });
    } else if (item.type === 'push_button_nc') {
      switches.push({ ...pins('left', 'right'), closed: () => !item.on });
    } else if (item.type === 'contact') {
      const scope = scopes.get(item.id);
      const relays = items.filter((relay) => scopes.get(relay.id) === scope &&
        (relay.type === 'relay' || relay.type === 'relay_spdt'));
      switches.push({ ...pins('left', 'right'), closed: () => relays.some((relay) => relay.energized) });
    } else if (conductingTypes.has(item.type)) {
      const { a, b } = pins('left', 'right');
      join(a, b);
    }
  }

  // number the static nets 0..n-1
  const nets = new Map<number, number>();
  const net = (id: number): number => {
    const top = root(id);
    let number = nets.get(top);
    if (number === undefined) {
      number = nets.size;
      nets.set(top, number);
    }
    return number;
  };
  const network: SimulationNetwork = {
    items, simulationWires, bridges,
    batteries: batteries.map((battery) => ({ positive: net(battery.positive), negative: net(battery.negative) })),
    contacts: contacts.map((relay) => ({ item: relay.item, com: net(relay.com), no: net(relay.no), nc: net(relay.nc) })),
    switches: switches.map((item) => ({ a: net(item.a), b: net(item.b), closed: item.closed })),
    coils: coils.map((coil) => ({ item: coil.item, a: net(coil.a), b: net(coil.b) })),
    lamps: lamps.map((lamp) => ({ item: lamp.item, a: net(lamp.a), b: net(lamp.b) })),
    wires: wires.map((entry) => ({ wire: entry.wire, net: net(entry.terminal) })),
    nets: 0,
  };
  network.nets = nets.size;
  return network;
}

/** Joins the static nets through the contacts and switches that are closed now. */
export function solveNetwork(network: SimulationNetwork): {
  root: (net: number) => number; poweredNetworks: Set<number>; isLoadEnergized: (a: number, b: number) => boolean;
} {
  // the static nets, joined by the contacts that are closed now
  const parents = new Int32Array(network.nets);
  for (let net = 0; net < network.nets; net++) parents[net] = net;
  const root = (net: number): number => {
    while (parents[net] !== net) {
      parents[net] = parents[parents[net]];
      net = parents[net];
    }
    return net;
  };
  const join = (a: number, b: number): void => {
    a = root(a);
    b = root(b);
    if (a !== b) parents[b] = a;
  };
  for (const relay of network.contacts) join(relay.com, relay.item.energized ? relay.no : relay.nc);
  for (const item of network.switches) if (item.closed()) join(item.a, item.b);

  const batteryNetworks = network.batteries.map((battery) => ({ positive: root(battery.positive), negative: root(battery.negative) }));
  const poweredNetworks = new Set(batteryNetworks.flatMap((battery) => [battery.positive, battery.negative]));
  const isLoadEnergized = (a: number, b: number): boolean => {
    const first = root(a);
    const second = root(b);
    return batteryNetworks.some(({ positive, negative }) =>
      (positive === first && negative === second) || (positive === second && negative === first));
  };
  return { root, poweredNetworks, isLoadEnergized };
}
