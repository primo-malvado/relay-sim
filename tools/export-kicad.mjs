#!/usr/bin/env node
// Exports one component of a relay-sim circuit as a KiCad schematic, ready for "Update PCB from
// Schematic": every relay of the component (composite components expanded) becomes a Songle
// SRD-05VDC-SL-C (KiCad symbol Relay:SANYOU_SRD_Form_C, footprint
// Relay_THT:Relay_SPDT_SANYOU_SRD_Series_Form_C), and the component's terminals go to connectors.
//
// Connections are drawn as net labels on short wire stubs (no wires between symbols): two pins with
// the same label are connected. Relay pins the simulator leaves unconnected get a no-connect flag.
//
//   SRD pins (KiCad symbol and footprint): 1 COM, 4 NC, 3 NO, 5 and 2 the coil (A1, A2 in the simulator)
//
// The file is in the KiCad 7 format (KiCad 7 and later open it). The symbols are copied from the KiCad
// symbol libraries installed on this machine (KICAD_SYMBOL_DIR, by default /usr/share/kicad/symbols),
// so they match the libraries exactly.
//
// A layout.json in the output folder (see tools/kicad-route.py) can swap the two coil pins of some
// relays (the coil has no polarity), to route the board on one copper layer.
//
// Usage: node tools/export-kicad.mjs <circuit.json> <component label> <output folder>
//   e.g. node tools/export-kicad.mjs public/program-asm.json "alu 8 bits" kicad/alu-8-bits

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const RELAY_PIN = { COM: '1', A2: '2', NO: '3', NC: '4', A1: '5' };
// the coil has no polarity: a relay in the layout's swap_coil list has A1 on pin 2 and A2 on pin 5
const SWAPPED_PIN = { ...RELAY_PIN, A2: '5', A1: '2' };
const SYMBOL_DIR = process.env.KICAD_SYMBOL_DIR ?? '/usr/share/kicad/symbols';
const RELAY_VALUE = 'SRD-05VDC-SL-C';
const RELAY_FOOTPRINT = 'Relay_THT:Relay_SPDT_SANYOU_SRD_Series_Form_C';
const HEADER_FOOTPRINT = (n) => `Connector_PinHeader_2.54mm:PinHeader_1x${String(n).padStart(2, '0')}_P2.54mm_Vertical`;
const POWER_FOOTPRINT = 'TerminalBlock_Phoenix:TerminalBlock_Phoenix_MKDS-1,5-2-5.08_1x02_P5.08mm_Horizontal';
const G = 2.54;

// ------------------------------------------------------------------ netlist
// The component's relays and nets, with composite components (and arrays) expanded.
export function netlist(circuit, label) {
  const definitions = new Map((circuit.definitions ?? []).map((definition) => [definition.id, definition]));
  // a component of the circuit with that label, or else a composite component (definition) with that name
  const top = circuit.components.find((item) => item.label === label);
  const root = top ? (top.type === 'custom' ? definitions.get(top.customId) ?? top.custom : null)
    : [...definitions.values()].find((definition) => definition.name === label);
  if (!root) throw new Error(top ? `"${label}" is not a composite component` : `the circuit has no component or definition "${label}"`);

  const parent = new Map();
  const find = (key) => {
    let at = key;
    while (parent.has(at) && parent.get(at) !== at) at = parent.get(at);
    return at;
  };
  const union = (a, b) => {
    const [x, y] = [find(a), find(b)];
    if (x !== y) parent.set(x, y);
  };
  const groupOf = (definition, port) => {
    if (port.groupName !== undefined) return { name: port.groupName.trim(), index: port.groupIndex };
    const marker = definition.components.find((item) => item.id === port.endpoint.id);
    const name = marker?.groupName ?? marker?.portGroup?.name;
    return name?.trim() ? { name: name.trim(), index: marker.groupIndex ?? marker.portGroup?.index } : undefined;
  };
  const relays = [];
  const ports = []; // [key, name] at the root
  const expand = (definition, path, owner) => {
    const byId = new Map(definition.components.map((item) => [item.id, item]));
    const sides = (id, side) => {
      if (!side.startsWith('group:')) return [side];
      const [, direction, name] = side.split(':');
      const child = definitions.get(byId.get(id).customId) ?? byId.get(id).custom;
      return child.ports.filter((port) => port.direction === direction && groupOf(child, port)?.name === name)
        .sort((a, b) => groupOf(child, a).index - groupOf(child, b).index).map((port) => port.id);
    };
    for (const item of definition.components) {
      const at = `${path}/${item.id}`;
      if (item.type === 'relay_spdt') relays.push({ key: at, label: item.label, owner, x: item.x, y: item.y });
      else if (item.type === 'input' || item.type === 'output') union(`${at}:left`, `${at}:right`);
      else if (item.type === 'custom') {
        const child = definitions.get(item.customId) ?? item.custom;
        for (const port of child.ports) union(`${at}:${port.id}`, `${at}/${port.endpoint.id}:${port.endpoint.side}`);
        expand(child, at, owner ?? item.label);
      } else throw new Error(`${at}: a ${item.type} cannot be exported`);
    }
    for (const wire of definition.wires) {
      const from = sides(wire.from.id, wire.from.side);
      const to = sides(wire.to.id, wire.to.side);
      if (from.length !== to.length) throw new Error(`${path}: ${wire.id} joins groups of different sizes`);
      from.forEach((side, k) => union(`${path}/${wire.from.id}:${side}`, `${path}/${wire.to.id}:${to[k]}`));
    }
  };
  expand(root, '', null);
  for (const port of root.ports) ports.push([`/${port.endpoint.id}:${port.endpoint.side}`, port.name]);

  // nets: the relay pins and root terminals on each
  const nets = new Map();
  const net = (key) => {
    const id = find(key);
    if (!nets.has(id)) nets.set(id, { pins: [], ports: [] });
    return nets.get(id);
  };
  for (const relay of relays) for (const pin of Object.keys(RELAY_PIN)) net(`${relay.key}:${pin}`).pins.push([relay, pin]);
  for (const [key, name] of ports) net(key).ports.push(name);
  return { root, relays, nets: [...nets.values()].filter((entry) => entry.pins.length || entry.ports.length) };
}

// ---------------------------------------------------------------- schematic
const uuidOf = (seed) => {
  const h = createHash('md5').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const uuid = (seed) => uuidOf(seed);
const q = (text) => JSON.stringify(String(text));
const n = (value) => Number(value.toFixed(4));
const font = (size = 1.27) => `(font (size ${size} ${size}))`;
const property = (name, value, x, y, { hide = false, justify = null, angle = 0 } = {}) =>
  `(property ${q(name)} ${q(value)} (at ${n(x)} ${n(y)} ${angle}) (effects ${font()}${justify ? ` (justify ${justify})` : ''}${hide ? ' hide' : ''}))`;
// terminal names on the board: "a[3]" -> A3, "Output array[3]" -> R3, "c" -> CIN, "~c" -> NC_IN ...
const RENAME = { 'output array': 'R', c: 'CIN', c_out: 'COUT' };
const pinName = (text) => {
  const [, base, index = ''] = /^(.*?)(?:\[(\d+)\])?$/.exec(text.trim());
  const name = RENAME[base.toLowerCase()] ?? base;
  // "~x": an active-low signal, drawn with an overbar (~{X})
  const plain = `${name}${index}`.replace(/\s+/g, '_').toUpperCase();
  return plain.startsWith('~') ? `~{${plain.slice(1)}}` : plain;
};

// A symbol of an installed KiCad library, as a schematic embeds it ("Library:Name"), and its pins
// (number -> [x, y], symbol units, y up).
const symbols = new Map();
function librarySymbol(library, name) {
  const key = `${library}:${name}`;
  if (symbols.has(key)) return symbols.get(key);
  const file = join(SYMBOL_DIR, `${library}.kicad_sym`);
  if (!existsSync(file)) throw new Error(`no KiCad symbol library ${file} (set KICAD_SYMBOL_DIR)`);
  const lines = readFileSync(file, 'utf8').split('\n');
  const first = lines.findIndex((line) => line.startsWith(`  (symbol ${q(name)}`));
  if (first < 0) throw new Error(`${file} has no symbol ${name}`);
  const last = lines.findIndex((line, k) => k > first && line === '  )');
  const text = lines.slice(first, last + 1).join('\n').replace(`(symbol ${q(name)}`, `(symbol ${q(key)}`);
  if (text.includes('(extends')) throw new Error(`${key} extends another symbol: not supported`);
  const pins = {};
  for (const m of text.matchAll(/\(pin \w+ \w+ \(at ([-\d.]+) ([-\d.]+) [-\d.]+\)[\s\S]*?\(number "([^"]+)"/g)) pins[m[3]] = [Number(m[1]), Number(m[2])];
  const symbol = { key, text: `  ${text.trim()}`, pins };
  symbols.set(key, symbol);
  return symbol;
}

export function schematic({ root, relays, nets }, { title, project, swapCoil = [] }) {
  const sheet = uuid(`${project}/sheet`);
  const items = [];
  const relaySymbol = librarySymbol('Relay', 'SANYOU_SRD_Form_C');
  const libraries = new Set([relaySymbol.text]);
  const placed = []; // [reference, kind, pins: [number, x, y, net]] for the check

  // net names: the root terminal, or the first relay pin on it
  const nameOf = new Map();
  // references: K1.. for the root's own relays, K<bit><n> inside the composite parts (bit 0 -> K11..)
  const owners = [...new Set(relays.map((relay) => relay.owner))];
  const byOwner = new Map(owners.map((owner) => [owner, relays.filter((relay) => relay.owner === owner)]));
  let index = 0;
  for (const [owner, list] of byOwner) {
    if (owner === null) list.forEach((relay, k) => { relay.reference = `K${k + 1}`; });
    else {
      index++;
      list.forEach((relay, k) => { relay.reference = `K${index}${k + 1}`; });
    }
  }
  for (const entry of nets) {
    if (entry.ports.length) entry.name = pinName(entry.ports[0]);
    else {
      const [relay, pin] = [...entry.pins].sort(([a], [b]) => a.reference.localeCompare(b.reference, 'en', { numeric: true }))[0];
      entry.name = `${relay.reference}_${pin}`;
    }
    for (const [relay, pin] of entry.pins) nameOf.set(`${relay.key}:${pin}`, entry);
  }

  const wire = (x1, y1, x2, y2, seed) => items.push(
    `(wire (pts (xy ${n(x1)} ${n(y1)}) (xy ${n(x2)} ${n(y2)})) (stroke (width 0) (type default)) (uuid ${(uuid(seed))}))`);
  const label = (text, x, y, angle, seed) => {
    const justify = { 0: 'left bottom', 90: 'left bottom', 180: 'right bottom', 270: 'right bottom' }[angle];
    items.push(`(label ${q(text)} (at ${n(x)} ${n(y)} ${angle}) (fields_autoplaced) (effects ${font()} (justify ${justify})) (uuid ${(uuid(seed))}))`);
  };
  const text = (value, x, y, size, seed) => items.push(
    `(text ${q(value)} (at ${n(x)} ${n(y)} 0) (effects ${font(size)} (justify left bottom)) (uuid ${(uuid(seed))}))`);
  const instance = (libId, reference, value, footprint, x, y, pins, extra = []) => items.push(`(symbol (lib_id ${q(libId)}) (at ${n(x)} ${n(y)} 0) (unit 1)
    (in_bom yes) (on_board yes) (dnp no) (uuid ${(uuid(`${project}/${reference}`))})
    ${property('Reference', reference, x + 11.43, y - 3.81, { justify: 'left' })}
    ${property('Value', value, x + 11.43, y - 1.27, { justify: 'left' })}
    ${property('Footprint', footprint, x + 11.43, y + 1.27, { hide: true, justify: 'left' })}
    ${property('Datasheet', '', x, y, { hide: true })}
    ${extra.join('\n    ')}
    ${pins.map((number) => `(pin ${q(number)} (uuid ${(uuid(`${project}/${reference}/${number}`))}))`).join(' ')}
    (instances (project ${q(project)} (path ${q(`/${sheet}`)} (reference ${q(reference)}) (unit 1)))))`);

  // relays: two composite parts (two bits) per row, the root's own relays in the first row (4 a row
  // when there are no parts)
  const LEFT = 101.6;
  const CELL = 40.64;
  const ROW = 50.8;
  const TOP = 40.64;
  const rows = [];
  let right = 0;
  let bottom = 0;
  const parts = [...byOwner].filter(([owner]) => owner !== null);
  if (byOwner.has(null)) {
    const own = byOwner.get(null);
    const per = parts.length ? own.length : 4;
    for (let k = 0; k < own.length; k += per) rows.push([[k ? '' : null, own.slice(k, k + per)]]);
  }
  for (let k = 0; k < parts.length; k += 2) rows.push(parts.slice(k, k + 2));
  rows.forEach((row, r) => {
    const y = TOP + 15.24 + r * ROW;
    let column = 0;
    for (const [owner, list] of row) {
      if (owner !== '') text(owner === null ? title : `bit ${owner}`, LEFT + column * CELL - 7.62, y - 20.32, 2.54, `${project}/text/${owner}`);
      for (const relay of list) {
        const x = LEFT + column * CELL;
        const pins = [];
        for (const [simPin, number] of Object.entries(swapCoil.includes(relay.reference) ? SWAPPED_PIN : RELAY_PIN)) {
          const [px, py] = relaySymbol.pins[number];
          const [ax, ay] = [x + px, y - py];
          const entry = nameOf.get(`${relay.key}:${simPin}`);
          const seed = `${project}/${relay.reference}/${number}`;
          pins.push([number, ax, ay, entry]);
          if (entry.pins.length + entry.ports.length < 2) {
            items.push(`(no_connect (at ${n(ax)} ${n(ay)}) (uuid ${(uuid(`${seed}/nc`))}))`);
            continue;
          }
          const ey = py > 0 ? ay - G : ay + G;
          wire(ax, ay, ax, ey, `${seed}/wire`);
          label(entry.name, ax, ey, py > 0 ? 90 : 270, `${seed}/label`);
        }
        instance('Relay:SANYOU_SRD_Form_C', relay.reference, RELAY_VALUE, RELAY_FOOTPRINT, x, y, Object.values(RELAY_PIN).sort(), [
          property('Sim', `${relay.owner === null ? '' : `bit ${relay.owner} / `}${relay.label}`, x + 11.43, y + 3.81, { justify: 'left' }),
        ]);
        placed.push([relay.reference, pins]);
        right = Math.max(right, x + CELL);
        bottom = Math.max(bottom, y + 30.48);
        column++;
      }
      column++;
    }
  });

  // connectors: the power, then the inputs, then the outputs
  const terminals = root.ports.map((port) => ({ name: pinName(port.name), direction: port.direction }));
  const power = terminals.filter((t) => /^v[+-]$/i.test(t.name));
  const groups = [
    ['J1', 'power', power, POWER_FOOTPRINT],
    ['J2', 'inputs', terminals.filter((t) => t.direction === 'input' && !power.includes(t)), null],
    ['J3', 'outputs', terminals.filter((t) => t.direction === 'output'), null],
  ].filter(([, , list]) => list.length);
  let cy = TOP;
  for (const [reference, what, list, footprint] of groups) {
    const x = 50.8;
    const count = list.length;
    const connector = librarySymbol('Connector_Generic', `Conn_01x${String(count).padStart(2, '0')}`);
    libraries.add(connector.text);
    const oy = cy + connector.pins['1'][1]; // pin 1 at cy
    text(what, x - 12.7, cy - 5.08, 1.27, `${project}/text/${reference}`);
    const pins = [];
    list.forEach((terminal, k) => {
      const [px, py] = connector.pins[String(k + 1)];
      const [ax, ay] = [x + px, oy - py];
      wire(ax, ay, ax - 5.08, ay, `${project}/${reference}/${k}/wire`);
      label(terminal.name, ax - 5.08, ay, 180, `${project}/${reference}/${k}/label`);
      pins.push([String(k + 1), ax, ay, nets.find((entry) => entry.ports.some((name) => pinName(name) === terminal.name))]);
    });
    instance(`Connector_Generic:Conn_01x${String(count).padStart(2, '0')}`, reference,
      what === 'power' ? 'V+ / V- (5 V)' : `ALU ${what}`, footprint ?? HEADER_FOOTPRINT(count), x, oy,
      Array.from({ length: count }, (_, k) => String(k + 1)));
    placed.push([reference, pins]);
    cy += G * count + 15.24;
  }
  bottom = Math.max(bottom, cy);
  // the smallest landscape sheet that holds it (the title block takes the bottom right corner)
  const [paper] = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]]
    .find(([, width, height]) => right + 15 <= width && bottom + 45 <= height) ?? ['A0'];

  const content = `(kicad_sch (version 20230121) (generator eeschema)
  (uuid ${sheet})
  (paper ${q(paper)})
  (title_block (title ${q(title)}) (comment 1 "Generated by tools/export-kicad.mjs from the relay-sim circuit")
    (comment 2 "Relays: Songle SRD-05VDC-SL-C (pins 1 COM, 4 NC, 3 NO, 2/5 coil)"))
  (lib_symbols
${[...libraries].join('\n')})
  ${items.join('\n  ')}
  (sheet_instances (path "/" (page "1"))))
`;
  return { content, placed };
}

const projectFile = (name) => JSON.stringify({
  meta: { filename: `${name}.kicad_pro`, version: 1 },
  sheets: [],
  boards: [],
}, null, 2) + '\n';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, label, folder] = process.argv.slice(2);
  if (!input || !label || !folder) {
    console.error('usage: node tools/export-kicad.mjs <circuit.json> <component label> <output folder>');
    process.exit(2);
  }
  const project = basename(folder);
  const list = netlist(JSON.parse(readFileSync(input, 'utf8')), label);
  // layout.json (written by tools/kicad-route.py): the relays whose coil pins are swapped
  const layoutFile = join(folder, 'layout.json');
  const swapCoil = existsSync(layoutFile) ? JSON.parse(readFileSync(layoutFile, 'utf8')).swap_coil ?? [] : [];
  const { content } = schematic(list, { title: label, project, swapCoil });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${project}.kicad_sch`), content);
  // what it was made from, so tools/kicad-route.py can make it again
  writeFileSync(join(folder, 'source.json'), JSON.stringify({ circuit: input, label }, null, 2) + '\n');
  // an existing project file keeps its settings (net classes, board setup)
  if (!existsSync(join(folder, `${project}.kicad_pro`))) writeFileSync(join(folder, `${project}.kicad_pro`), projectFile(project));
  const used = list.nets.filter((entry) => entry.pins.length + entry.ports.length > 1).length;
  console.log(`wrote ${folder}: ${list.relays.length} relays, ${used} nets, ${list.root.ports.length} terminals`);
}
