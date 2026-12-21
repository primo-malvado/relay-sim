// The circuit model: component, wire and definition types, and the constants of the relay and the canvas.
export type ComponentType = 'battery' | 'switch' | 'push_button_no' | 'push_button_nc' | 'clock' | 'relay' | 'relay_spdt' | 'contact' | 'lamp' | 'fuse' | 'input' | 'output' | 'custom';
export type TerminalSide = string;
export type ToolMode = 'select' | 'wire';
export type RelayDelayMultiplier = 1 | 10 | 100 | 1000;

export const COMPONENT_SCALE = 0.5;
export const RELAY_ACTUATION_MS = 20;
export const RELAY_RELEASE_MS = 10;
export const ROUTE_CELL = 64;
export const ROUTE_BUDGET_MS = 40;
export const NO_POWER_CONNECTIONS: never[] = [];
export const NO_INPUT_CONNECTIONS: never[] = [];

// SPDT relay drawn from above, as the SRD-05VDC-SL-C footprint (Relay_THT:Relay_SPDT_SANYOU_SRD_Series_Form_C):
// body (-1.3, -7.7)..(18.3, 7.7) mm, pads in mm. The card starts 10 px below the component's top.
export const RELAY_WIDTH = 176;
export const RELAY_PX_PER_MM = RELAY_WIDTH / 19.6;
export const RELAY_BODY_HEIGHT = Math.round(15.4 * RELAY_PX_PER_MM);
export const RELAY_HEIGHT = 10 + RELAY_BODY_HEIGHT;
export const RELAY_PADS_MM: [side: string, name: string, x: number, y: number][] = [
  ['COM', 'COM', 0, 0],
  ['NC', 'NF', 14.2, -6],
  ['NO', 'NA', 14.15, 6.05],
  ['A1', 'Bobina A1', 1.95, -5.95],
  ['A2', 'Bobina A2', 1.95, 6.05],
];
// Pad centres in card pixels (no 10 px offset), as the artwork's viewBox uses them.
export const RELAY_PAD_PX = Object.fromEntries(RELAY_PADS_MM.map(([side, , x, y]) =>
  [side, { x: Math.round((x + 1.3) * RELAY_PX_PER_MM), y: Math.round((y + 7.7) * RELAY_PX_PER_MM) }]));

export interface RelayTransition {
  target: boolean;
  startedAt: number;
  duration: number;
  deadline: number;
}

// The longest a batch of relay steps may run before the page gets a chance to redraw.
export const RELAY_STEP_BUDGET_MS = 50;
// The longest a clock pulse waits for the relay steps due before it.
export const CLOCK_CATCH_UP_MS = 500;

export interface CustomPort {
  id: string;
  name: string;
  direction: 'input' | 'output';
  endpoint: WireEndpoint;
  groupName?: string;
  groupIndex?: number;
}

export interface CustomPin {
  side: string;
  name: string;
  direction: 'input' | 'output';
  ports: CustomPort[];
}

export interface CustomDefinition {
  id: string;
  name: string;
  components: CircuitComponent[];
  wires: CircuitWire[];
  ports: CustomPort[];
  arrayDirection?: 'input' | 'output';
  lampArray?: true;
  sevenSegment?: true;
}

export interface CircuitComponent {
  id: string;
  type: ComponentType;
  x: number;
  y: number;
  label: string;
  on: boolean;
  energized: boolean;
  pinLabels?: Partial<Record<TerminalSide, string>>;
  rotation?: number;
  intervalMs?: number;
  groupName?: string;
  groupIndex?: number;
  custom?: CustomDefinition;
}

export type StoredComponent = Omit<CircuitComponent, 'custom'> & { customId?: string };
export type StoredDefinition = Omit<CustomDefinition, 'components'> & { components: StoredComponent[] };

export interface WireEndpoint {
  id: string;
  side: TerminalSide;
}

export interface CircuitWire {
  id: string;
  from: WireEndpoint;
  to: WireEndpoint;
  energized: boolean;
}

export interface PendingGroupConnection {
  from: WireEndpoint;
  to: WireEndpoint;
  group: WireEndpoint;
  name: string;
  members: { side: string; label: string }[];
}

export interface PowerConnection {
  wire: CircuitWire;
  source: CircuitComponent;
  endpoint: WireEndpoint;
  polarity: '+' | '-';
}

export interface InputConnection {
  wire: CircuitWire;
  source: CircuitComponent;
  endpoint: WireEndpoint;
}

export interface TerminalPin {
  side: TerminalSide;
  name: string;
  label?: string;
  x: number;
  y: number;
  labelX?: number;
  labelY?: number;
  align?: 'left-label' | 'right-label';
}

export interface SimulationNetwork {
  items: CircuitComponent[];
  simulationWires: CircuitWire[];
  bridges: CircuitEdge[];
  nets: number;
  batteries: { positive: number; negative: number }[];
  contacts: { item: CircuitComponent; com: number; no: number; nc: number }[];
  switches: { a: number; b: number; closed: () => boolean }[];
  coils: { item: CircuitComponent; a: number; b: number }[];
  lamps: { item: CircuitComponent; a: number; b: number }[];
  wires: { wire: CircuitWire; net: number }[];
}

export interface CircuitEdge {
  a: string;
  b: string;
  wire?: CircuitWire;
}

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface WireRoute {
  path: string;
  blocked: boolean;
  points: Point[];
  net: string;
}

export type Selection = { kind: 'component'; id: string } | { kind: 'wire'; id: string } | null;

export interface CircuitTabState {
  id: number;
  components: CircuitComponent[];
  wires: CircuitWire[];
  projectName: string;
  selected: Selection;
  tool: ToolMode;
  relayDelayMultiplier: RelayDelayMultiplier;
}

export type CircuitTab = CircuitTabState & (
  | { original: null; parentId: null }
  | { original: CustomDefinition; parentId: number }
);

export const COMPONENT_DEFINITIONS: Record<ComponentType, { name: string; short: string; info: string }> = {
  battery: { name: 'Battery', short: 'Battery', info: '24 V power source' },
  switch: { name: 'Switch', short: 'Switch', info: 'Manual normally-open contact' },
  push_button_no: { name: 'Push button NO', short: 'Push button NO', info: 'Momentary normally-open push button' },
  push_button_nc: { name: 'Push button NC', short: 'Push button NC', info: 'Momentary normally-closed push button' },
  clock: { name: 'Clock', short: 'Clock', info: 'Periodic two-terminal pulse generator' },
  relay: { name: 'Relay coil', short: 'Coil', info: '24 V control coil' },
  relay_spdt: { name: 'Relay (SPDT)', short: 'Relay SPDT', info: 'A1/A2 coil · COM, NC and NO contacts' },
  contact: { name: 'NO contact', short: 'NO contact', info: 'Normally-open contact' },
  lamp: { name: 'Lamp', short: 'Lamp', info: '24 V indicator' },
  fuse: { name: 'Fuse', short: 'Fuse', info: 'Circuit protection' },
  input: { name: 'Input', short: 'Input', info: 'External input · circuit on the right' },
  output: { name: 'Output', short: 'Output', info: 'Circuit on the left · external output' },
  custom: { name: 'Custom component', short: 'Custom', info: 'Reusable circuit' },
};

export function isComponentType(value: unknown): value is ComponentType {
  return typeof value === 'string' && Object.hasOwn(COMPONENT_DEFINITIONS, value);
}

export function isPushButton(type: ComponentType): boolean {
  return type === 'push_button_no' || type === 'push_button_nc';
}

export function isSwitchLike(type: ComponentType): boolean {
  return type === 'switch' || isPushButton(type) || type === 'clock';
}

export function isTerminalSide(value: unknown): value is TerminalSide {
  return ['left', 'right', 'COM', 'NC', 'NO', 'A1', 'A2'].some((side) => side === value);
}

/** Type name shown for a component: a custom component shows its definition's name. */
export function typeName(item: CircuitComponent): string {
  return item.type === 'custom' && item.custom?.name ? item.custom.name : COMPONENT_DEFINITIONS[item.type].name;
}
