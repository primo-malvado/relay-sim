import { AfterViewChecked, ChangeDetectorRef, Component, DoCheck, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import fullAdderExample from '../../public/full-adder.json';
import logicGatesExample from '../../public/logic-gates.json';
import alu74181Example from '../../public/alu-74181.json';
import latchMemoryExample from '../../public/latch-memory.json';
import counterExample from '../../public/counter.json';
import fibonacciExample from '../../public/cpu-fibonacci.json';
import relayLampExample from '../../public/relay-lamp.json';
import { track } from './track';

import { CLOCK_CATCH_UP_MS, COMPONENT_DEFINITIONS, COMPONENT_SCALE, CircuitComponent, CircuitEdge, CircuitTab, CircuitTabState, CircuitWire, ComponentType, CustomDefinition, InputConnection, PendingGroupConnection, Point, PowerConnection, RELAY_WIDTH, RelayDelayMultiplier, Selection, SimulationNetwork, TerminalPin, TerminalSide, ToolMode, WireEndpoint, isPushButton, isSwitchLike, typeName } from './circuit';
import { componentBounds, componentSize, lampArrayPorts, pinOnLeft, pinsOf } from './geometry';
import { arrangeLayout, chooseCoilSwaps } from './arrange';
import { ClockTimers } from './clock-timers';
import { checkConnection } from './connections';
import { definitionFromSelection, editDefinition } from './custom-edit';
import { arrayDefinition, arrayIndexesOf, arrayKind, parseArrayIndexes, resizeArray, SEVEN_SEGMENTS, sevenSegmentDefinition } from './arrays';
import { MarkerConnections } from './markers';
import { TruthTableDialog } from './truth-table-dialog';
import { CustomComponentDialog } from './custom-component-dialog';
import { ArrayDialog } from './array-dialog';
import { WireRouter } from './wire-router';
import { RelayClock } from './relay-clock';
import { buildNetwork, expandCircuit, solveNetwork } from './simulation';
import { isCustomDefinition, isRelayDelayMultiplier, readGroupedComponent, readLibrary, projectFile, ProjectFile, readProject, sameCustomDefinition, storeComponents, storedLibrary, withProjectDefinitions } from './project-file';
import { COMPONENT_ARTWORK, SYMBOL_MARKUP } from './artwork';
import { customPins, groupForMember, groupIndexes, portGroup, RELAY_PINS } from './custom-pins';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [TruthTableDialog, CustomComponentDialog, ArrayDialog],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit, OnDestroy, DoCheck, AfterViewChecked {
  @ViewChild('canvas') private canvasRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvasWrap') private canvasWrapRef?: ElementRef<HTMLDivElement>;
  @ViewChild('wireLayer') private wireLayerRef?: ElementRef<SVGSVGElement>;

  readonly componentOrder: ComponentType[] = ['battery', 'switch', 'push_button_no', 'push_button_nc', 'clock', 'relay_spdt', 'lamp', 'input', 'output'];
  readonly componentScale = COMPONENT_SCALE;
  // The drawing area is at least 5600 x 3400 and grows to hold every component, with room to
  // keep adding to the right and below.
  get canvasWidth(): number {
    let right = 0;
    for (const item of this.components) right = Math.max(right, item.x);
    return Math.max(5600, Math.ceil((right + 800) / 200) * 200);
  }

  get canvasHeight(): number {
    let bottom = 0;
    for (const item of this.components) bottom = Math.max(bottom, item.y);
    return Math.max(3400, Math.ceil((bottom + 900) / 200) * 200);
  }
  readonly relayDelayMultipliers: RelayDelayMultiplier[] = [1, 10, 100, 1000];
  readonly definitions = COMPONENT_DEFINITIONS;
  readonly typeName = typeName;

  readonly symbols: Record<ComponentType, SafeHtml>;
  private readonly componentArtwork: Record<ComponentType, { inactive: SafeHtml; active: SafeHtml }>;

  components: CircuitComponent[] = [];
  wires: CircuitWire[] = [];
  projectName = 'New circuit';
  selected: Selection = null;
  tool: ToolMode = 'select';
  connectingFrom: WireEndpoint | null = null;
  pendingGroupConnection: PendingGroupConnection | null = null;
  arrayEditor: 'input' | 'output' | 'lamp' | null = null;
  arrayIndexes = '0, 1, 2, 3';
  private arrayResizeTarget: CircuitComponent | null = null;
  get arrayResizing(): boolean { return this.arrayResizeTarget !== null; }
  running = false;
  relayDelayMultiplier: RelayDelayMultiplier = 1;
  fileMenuOpen = false;
  examplesOpen = false;
  zoom = 100;
  toastMessage = '';
  customLibrary: CustomDefinition[] = [];
  private customLibraryReadFailed = false;
  private customLibraryDirty = false;
  customEditorOpen = false;
  truthTableOpen = false;
  truthTableText = 'a,b,c,|,cout,sum\n0,0,0,|,0,0\n0,0,1,|,0,1\n0,1,0,|,0,1\n0,1,1,|,1,0\n' +
    '1,0,0,|,0,1\n1,0,1,|,1,0\n1,1,0,|,1,0\n1,1,1,|,1,1';
  circuitTabs: CircuitTab[] = [];
  activeTabId = 0;
  private nextTabId = 1;
  private simulationItems: CircuitComponent[] = [];
  private readonly internalItems = new Map<string, CircuitComponent>();
  private simulationBridges: CircuitEdge[] = [];
  private simulationWires: CircuitWire[] = [];
  private simulationScopes = new Map<string, string>();
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private idCounter = 1;
  private dragState: { item: CircuitComponent; offsetX: number; offsetY: number } | null = null;
  private terminalDrag: { from: WireEndpoint; pointerId: number; pointer: Point } | null = null;
  private coilLayout = '';
  private swappedCoils = new Set<string>();
  private readonly relays = new RelayClock({
    multiplier: () => this.relayDelayMultiplier,
    switchRelay: (id, target) => {
      const item = this.simulationItems.find((component) => component.id === id);
      if (item) {
        item.energized = target;
        this.playRelaySound(target);
      }
    },
    recalculate: () => this.calculateSimulation(),
    redraw: () => this.changeDetector.markForCheck(),
  });
  // Wire routes, cached per layout and computed a slice at a time.
  private readonly router = new WireRouter({
    components: () => this.components,
    wires: () => this.wires,
    size: () => ({ width: this.canvasWidth, height: this.canvasHeight }),
    hidden: (wire) => this.hiddenConnection(wire),
    physicalPin: (item, side) => this.physicalPin(item, side),
    dragged: () => this.dragState?.item,
    redraw: () => this.changeDetector.detectChanges(),
  });
  private readonly clocks = new ClockTimers({
    live: (item) => this.running && this.simulationItems.includes(item),
    beforePulse: () => this.relays.run(CLOCK_CATCH_UP_MS),
    afterPulse: () => {
      this.calculateSimulation();
      this.changeDetector.detectChanges();
    },
  });
  private readonly relayOpenAudio = new Audio('relay-open.mp3');
  private readonly relayCloseAudio = new Audio('relay-close.mp3');

  constructor(sanitizer: DomSanitizer, private readonly changeDetector: ChangeDetectorRef) {
    const trust = (markup: string): SafeHtml => sanitizer.bypassSecurityTrustHtml(markup);
    this.relayOpenAudio.preload = 'auto';
    this.relayCloseAudio.preload = 'auto';
    this.symbols = {
      battery: trust(SYMBOL_MARKUP.battery),
      switch: trust(SYMBOL_MARKUP.switch),
      push_button_no: trust(SYMBOL_MARKUP.push_button_no),
      push_button_nc: trust(SYMBOL_MARKUP.push_button_nc),
      clock: trust(SYMBOL_MARKUP.clock),
      relay: trust(SYMBOL_MARKUP.relay),
      relay_spdt: trust(SYMBOL_MARKUP.relay_spdt),
      contact: trust(SYMBOL_MARKUP.contact),
      lamp: trust(SYMBOL_MARKUP.lamp),
      fuse: trust(SYMBOL_MARKUP.fuse),
      input: trust(SYMBOL_MARKUP.input),
      output: trust(SYMBOL_MARKUP.output),
      custom: trust(SYMBOL_MARKUP.custom),
    };
    this.componentArtwork = {
      battery: { inactive: trust(COMPONENT_ARTWORK.battery.inactive), active: trust(COMPONENT_ARTWORK.battery.active) },
      switch: { inactive: trust(COMPONENT_ARTWORK.switch.inactive), active: trust(COMPONENT_ARTWORK.switch.active) },
      push_button_no: { inactive: trust(COMPONENT_ARTWORK.push_button_no.inactive), active: trust(COMPONENT_ARTWORK.push_button_no.active) },
      push_button_nc: { inactive: trust(COMPONENT_ARTWORK.push_button_nc.inactive), active: trust(COMPONENT_ARTWORK.push_button_nc.active) },
      clock: { inactive: trust(COMPONENT_ARTWORK.clock.inactive), active: trust(COMPONENT_ARTWORK.clock.active) },
      relay: { inactive: trust(COMPONENT_ARTWORK.relay.inactive), active: trust(COMPONENT_ARTWORK.relay.active) },
      relay_spdt: { inactive: trust(COMPONENT_ARTWORK.relay_spdt.inactive), active: trust(COMPONENT_ARTWORK.relay_spdt.active) },
      contact: { inactive: trust(COMPONENT_ARTWORK.contact.inactive), active: trust(COMPONENT_ARTWORK.contact.active) },
      lamp: { inactive: trust(COMPONENT_ARTWORK.lamp.inactive), active: trust(COMPONENT_ARTWORK.lamp.active) },
      fuse: { inactive: trust(COMPONENT_ARTWORK.fuse.inactive), active: trust(COMPONENT_ARTWORK.fuse.active) },
      input: { inactive: trust(COMPONENT_ARTWORK.input.inactive), active: trust(COMPONENT_ARTWORK.input.active) },
      output: { inactive: trust(COMPONENT_ARTWORK.output.inactive), active: trust(COMPONENT_ARTWORK.output.active) },
      custom: { inactive: trust(COMPONENT_ARTWORK.custom.inactive), active: trust(COMPONENT_ARTWORK.custom.active) },
    };
  }

  get selectedComponent(): CircuitComponent | undefined {
    return this.selected?.kind === 'component' ? this.getComponent(this.selected.id) : undefined;
  }

  get editingCustom(): (CircuitTabState & { original: CustomDefinition; parentId: number }) | null {
    const tab = this.circuitTabs.find((entry) => entry.id === this.activeTabId);
    return tab && tab.original !== null ? tab : null;
  }

  get selectedWire(): CircuitWire | undefined {
    return this.selected?.kind === 'wire' ? this.wires.find((wire) => wire.id === this.selected?.id) : undefined;
  }

  get activeRelayCount(): number {
    return this.components.filter((item) => (item.type === 'relay' || item.type === 'relay_spdt') && item.energized).length;
  }

  get litLampCount(): number {
    return this.components.filter((item) => item.type === 'lamp' && item.energized).length;
  }

  get terminalPreviewPath(): string | null {
    const drag = this.terminalDrag;
    const item = drag ? this.getComponent(drag.from.id) : undefined;
    if (!drag || !item) return null;

    const start = this.router.pinPosition(item, drag.from.side);
    const end = drag.pointer;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.hypot(dx, dy);
    const handle = Math.max(14, Math.min(120, distance * 0.42));
    const direction = this.router.pinDirection(item, drag.from.side);
    const control1 = { x: start.x + direction.x * handle, y: start.y + direction.y * handle };
    const control2 = distance
      ? { x: end.x - dx / distance * handle, y: end.y - dy / distance * handle }
      : end;
    return `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`;
  }

  ngOnInit(): void {
    this.loadCustomLibrary();
    if (this.loadProject()) this.showProjectLoaded('Previous project loaded.');
    // ?example=<name> from the landing page; fetchExample only accepts names in its own map.
    const example = new URLSearchParams(location.search).get('example');
    if (example) void this.fetchExample(`${example}.json`);
    // #circuit=<base64url JSON> from `npm run optimize`; the fragment never reaches a server.
    const shared = /^#circuit=([\w-]+)$/.exec(location.hash)?.[1];
    if (shared) this.openSharedCircuit(shared);
  }

  /** Replaces the circuit with the smallest relay circuit for the truth table, like Import does. */
  /** The truth table dialog loads its circuit like an imported file. */
  readonly applyGenerated = (project: unknown): boolean => this.applyProject(project);

  truthTableGenerated(message: string): void {
    this.truthTableOpen = false;
    this.arrangeComponents();
    this.showToast(message);
  }


  private openSharedCircuit(encoded: string): void {
    // Drop the fragment first, so a reload keeps the user's edits instead of reopening the link.
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
      const value: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
      // applyProject validates the link like an imported file.
      if (!this.applyProject(value)) {
        this.showToast('The circuit in the link is not valid.');
        return;
      }
      this.arrangeComponents();
      this.showProjectLoaded('Circuit from the link loaded.');
    } catch {
      this.showToast('The circuit in the link could not be read.');
    }
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.router.dispose();
    this.stopClockTimers();
    this.relays.clear();
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.arrayEditor) {
      if (event.key === 'Escape') this.closeArrayEditor();
      return;
    }
    if (this.pendingGroupConnection) {
      if (event.key === 'Escape') this.cancelGroupConnection();
      return;
    }
    if (this.customEditorOpen) {
      if (event.key === 'Escape') this.customEditorOpen = false;
      return;
    }
    // the dialog closes itself on Escape
    if (this.truthTableOpen) return;
    const target = event.target;
    const editing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (this.editingCustom) this.saveCustomDefinitionEdits();
      else this.saveProject();
    } else if (!editing && (event.key === 'Delete' || event.key === 'Backspace')) {
      this.deleteSelection();
    } else if (!editing && event.key === 'Escape') {
      this.selected = null;
      this.connectingFrom = null;
      this.setTool('select');
    } else if (!editing && event.key.toLowerCase() === 'r') {
      this.rotateSelection();
    } else if (!editing && event.key.toLowerCase() === 'w') {
      this.setTool('wire');
    } else if (!editing && event.key.toLowerCase() === 'v') {
      this.setTool('select');
    }
  }

  updateProjectName(event: Event): void {
    this.projectName = (event.target as HTMLInputElement).value;
  }

  updateComponentName(event: Event, item: CircuitComponent): void {
    item.label = (event.target as HTMLInputElement).value;
  }

  updatePinLabel(event: Event, item: CircuitComponent, side: TerminalSide): void {
    item.pinLabels = { ...item.pinLabels, [side]: (event.target as HTMLInputElement).value };
  }

  pinLabel(item: CircuitComponent, pin: TerminalPin): string {
    return item.pinLabels?.[pin.side] ?? pin.label ?? '';
  }

  updateGroupName(event: Event, item: CircuitComponent): void {
    const name = (event.target as HTMLInputElement).value;
    item.groupName = name;
    if (name.trim() && item.groupIndex === undefined) {
      const suffix = item.label.match(/(\d+)$/);
      if (suffix) item.groupIndex = Number(suffix[1]);
    }
  }

  updateGroupIndex(event: Event, item: CircuitComponent): void {
    const value = (event.target as HTMLInputElement).value;
    item.groupIndex = value === '' ? undefined : Number(value);
  }



  private physicalPin(item: CircuitComponent, side: string): TerminalPin | undefined {
    const group = groupForMember(item.custom, side);
    return this.getPins(item).find((pin) => pin.side === (group?.side ?? side));
  }

  isGroupTerminal(endpoint: WireEndpoint): boolean {
    return groupIndexes(this.getComponent(endpoint.id)?.custom, endpoint.side) !== null;
  }

  getPins(item: CircuitComponent): TerminalPin[] {
    return pinsOf(item, item.type === 'relay_spdt' && this.coilSwaps().has(item.id));
  }


  pinName(item: CircuitComponent | undefined, side: TerminalSide): string {
    if (item?.type === 'custom' && item.custom) {
      const group = groupForMember(item.custom, side);
      if (group) {
        const port = group.ports.find((entry) => entry.id === side)!;
        const index = portGroup(item.custom, port)?.index;
        return `${group.name}[${index}] (${port.name})`;
      }
      return this.getPins(item).find((pin) => pin.side === side)?.name ?? side;
    }
    if (item?.type === 'relay_spdt') return RELAY_PINS.find((pin) => pin.side === side)?.name ?? side;
    if (item?.type === 'input') return side === 'left' ? 'external' : 'circuit';
    if (item?.type === 'output') return side === 'left' ? 'circuit' : 'external';
    return side === 'left' ? 'left' : 'right';
  }

  componentDrawing(item: CircuitComponent): SafeHtml {
    const isActive = isSwitchLike(item.type) ? item.on : item.energized;
    return this.componentArtwork[item.type][isActive ? 'active' : 'inactive'];
  }

  isSelected(kind: 'component' | 'wire', id: string): boolean {
    return this.selected?.kind === kind && this.selected.id === id;
  }

  addComponent(type: ComponentType): void {
    if (this.running) {
      this.showToast('Stop the simulation before adding components.');
      return;
    }
    const wrap = this.canvasWrapRef?.nativeElement;
    const index = this.components.length;
    const x = wrap
      ? Math.max(25, Math.round((wrap.scrollLeft + wrap.clientWidth * 0.35) * 100 / this.zoom / 22) * 22)
      : 210 + (index % 4) * 190;
    const y = wrap
      ? Math.max(55, Math.round((wrap.scrollTop + wrap.clientHeight * 0.35) * 100 / this.zoom / 22) * 22)
      : 170 + Math.floor(index / 4) * 140;
    const item: CircuitComponent = {
      id: this.makeId('c'),
      type,
      x,
      y,
      label: COMPONENT_DEFINITIONS[type].short,
      on: false,
      energized: false,
      rotation: 0,
      ...(type === 'clock' ? { intervalMs: 1000 } : {}),
    };
    this.components = [...this.components, item];
    this.selected = { kind: 'component', id: item.id };
    this.setTool('select');
  }

  openCustomEditor(): void {
    if (this.running || this.circuitTabs.length || !this.components.length) {
      this.showToast('Stop the simulation and add components first.');
      return;
    }
    this.customEditorOpen = true;
  }

  saveCustomComponent(name: string, selection: ReadonlySet<string>): void {
    const definition = definitionFromSelection(name.trim(), this.components, this.wires, selection);
    if (typeof definition === 'string') {
      this.showToast(definition);
      return;
    }
    if (this.customLibraryReadFailed) {
      this.showToast('The saved component library could not be read; it was not overwritten.');
      return;
    }
    const library = [...this.customLibrary, definition];
    try {
      this.saveCustomLibrary(library);
    } catch {
      this.showToast('The component could not be saved in the browser.');
      return;
    }
    this.customLibrary = library;
    this.customLibraryDirty = false;
    this.customEditorOpen = false;
    this.showToast('Component saved to the library.');
  }

  editCustomDefinition(item: CircuitComponent): void {
    if (this.running || item.type !== 'custom' || !item.custom) {
      this.showToast('Stop the simulation before editing a custom component.');
      return;
    }
    const definition = item.custom;
    if (!this.circuitTabs.length) {
      this.circuitTabs = [{
        id: 0,
        original: null,
        parentId: null,
        components: this.components,
        wires: this.wires,
        projectName: this.projectName,
        selected: this.selected,
        tool: this.tool,
        relayDelayMultiplier: this.relayDelayMultiplier,
      }];
    }
    const existing = this.circuitTabs.find((tab) => tab.original?.id === definition.id &&
      sameCustomDefinition(tab.original, definition));
    if (existing) {
      this.switchCircuitTab(existing.id);
      return;
    }
    this.captureActiveTab();
    const tab: CircuitTab = {
      id: this.nextTabId++,
      parentId: this.activeTabId,
      original: structuredClone(definition),
      components: structuredClone(definition.components),
      wires: structuredClone(definition.wires),
      projectName: definition.name,
      selected: null,
      tool: 'select',
      relayDelayMultiplier: this.relayDelayMultiplier,
    };
    this.circuitTabs = [...this.circuitTabs, tab];
    this.fileMenuOpen = false;
    this.examplesOpen = false;
    this.activateCircuitTab(tab);
    const ids = [...this.components.map((entry) => entry.id), ...this.wires.map((wire) => wire.id)]
      .map((id) => Number(id.split('-').pop())).filter(Number.isFinite);
    if (ids.length) this.idCounter = Math.max(this.idCounter, ...ids.map((id) => id + 1));
  }

  private captureActiveTab(): void {
    const tab = this.circuitTabs.find((entry) => entry.id === this.activeTabId);
    if (!tab) return;
    Object.assign(tab, {
      components: this.components,
      wires: this.wires,
      projectName: this.projectName,
      selected: this.selected,
      tool: this.tool,
      relayDelayMultiplier: this.relayDelayMultiplier,
    });
  }

  switchCircuitTab(id: number): void {
    if (id === this.activeTabId) return;
    if (this.running) {
      this.showToast('Stop the simulation before switching circuits.');
      return;
    }
    const tab = this.circuitTabs.find((entry) => entry.id === id);
    if (!tab) return;
    this.captureActiveTab();
    this.activateCircuitTab(tab);
  }

  private activateCircuitTab(tab: CircuitTab): void {
    this.stopClockTimers();
    this.relays.clear();
    this.internalItems.clear();
    this.running = false;
    this.activeTabId = tab.id;
    this.components = tab.components;
    this.wires = tab.wires;
    this.projectName = tab.projectName;
    this.selected = tab.selected;
    this.connectingFrom = null;
    this.dragState = null;
    this.terminalDrag = null;
    this.relayDelayMultiplier = tab.relayDelayMultiplier;
    this.setTool(tab.tool);
  }

  private closeActiveCustomTab(): void {
    const session = this.editingCustom;
    if (!session) return;
    const parent = this.circuitTabs.find((tab) => tab.id === session.parentId);
    this.circuitTabs = this.circuitTabs.filter((tab) => tab.id !== session.id);
    if (parent) this.activateCircuitTab(parent);
    if (this.circuitTabs.length === 1) this.circuitTabs = [];
  }

  private hasChildTabs(id: number): boolean {
    return this.circuitTabs.some((tab) => tab.parentId === id);
  }

  cancelCustomDefinitionEdits(): void {
    const session = this.editingCustom;
    if (!session) return;
    if (this.hasChildTabs(session.id)) {
      this.showToast('Save or cancel the nested circuit tabs first.');
      return;
    }
    if (!window.confirm('Discard changes to this custom component?')) return;
    this.closeActiveCustomTab();
    this.showToast('Custom component edits discarded.');
  }

  saveCustomDefinitionEdits(): void {
    const session = this.editingCustom;
    if (!session) return;
    if (this.running) {
      this.showToast('Stop the simulation before saving the custom component.');
      return;
    }
    if (this.hasChildTabs(session.id)) {
      this.showToast('Save or cancel the nested circuit tabs first.');
      return;
    }
    if (this.customLibraryReadFailed) {
      this.showToast('The saved component library could not be read; it was not overwritten.');
      return;
    }
    const name = this.projectName.trim();
    const edit = editDefinition(session.original, session.id, name, this.components, this.wires, this.circuitTabs, this.customLibrary);
    if (typeof edit === 'string') {
      this.showToast(edit);
      return;
    }
    const { projectTab, updatedTabs, updatedLibrary } = edit;
    let previousProject: string | null;
    let project: string;
    try {
      previousProject = localStorage.getItem('rele-lab-project');
      project = JSON.stringify(projectFile(projectTab.components, projectTab.wires, projectTab.projectName, projectTab.relayDelayMultiplier));
      localStorage.setItem('rele-lab-project', project);
    } catch {
      this.showToast('The edited circuit could not be saved in the browser.');
      return;
    }
    try {
      this.saveCustomLibrary(updatedLibrary);
    } catch {
      try {
        if (previousProject === null) localStorage.removeItem('rele-lab-project');
        else localStorage.setItem('rele-lab-project', previousProject);
        this.showToast('The component library could not be saved; changes were not applied.');
      } catch {
        this.showToast('The library could not be saved and the previous saved circuit could not be restored.');
      }
      return;
    }
    this.customLibrary = updatedLibrary;
    this.customLibraryDirty = false;
    this.circuitTabs = updatedTabs;
    this.closeActiveCustomTab();
    this.showToast('Custom component updated in the circuit and library.');
  }

  saveCustomComponentFile(definition: CustomDefinition): void {
    try {
      const { components, definitions } = storeComponents([{
        id: 'root', type: 'custom', x: 0, y: 0, label: definition.name,
        on: false, energized: false, custom: definition,
      }]);
      const blob = new Blob([JSON.stringify({
        version: 2, kind: 'grouped-circuit', root: components[0].customId, definitions,
      }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${definition.name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'circuito-agrupado'}.json`;
      link.click();
      URL.revokeObjectURL(url);
      this.showToast('Grouped circuit exported.');
    } catch {
      this.showToast('The grouped circuit could not be exported.');
    }
  }

  importCustomComponent(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (this.running || this.circuitTabs.length) {
      this.showToast('Stop the simulation before adding components.');
      return;
    }

    file.text().then((text) => {
      try {
        if (this.running || this.circuitTabs.length) {
          this.showToast('Stop the simulation and finish editing before loading a grouped circuit.');
          return;
        }
        const value: unknown = JSON.parse(text);
        const definition = readGroupedComponent(value);
        if (!definition) {
          this.showToast('The file does not contain a valid grouped circuit.');
          return;
        }
        this.registerProjectComponents([{
          id: 'imported-custom-component',
          type: 'custom',
          x: 0,
          y: 0,
          label: definition.name,
          on: false,
          energized: false,
          custom: definition,
        }]);
        this.addCustomComponent(definition);
        this.showProjectLoaded('Grouped circuit loaded.');
        this.changeDetector.markForCheck();
      } catch {
        this.showToast('The grouped circuit file could not be read.');
      }
    }).catch(() => {
      this.showToast('The grouped circuit file could not be read.');
    });
  }

  addCustomComponent(definition: CustomDefinition, position?: Point): void {
    if (this.running) {
      this.showToast('Stop the simulation before adding components.');
      return;
    }
    this.addComponent('custom');
    const item = this.selectedComponent;
    if (!item) return;
    item.custom = structuredClone(definition);
    item.label = definition.name;
    if (position) {
      item.x = Math.max(12, Math.round(position.x - 88));
      item.y = Math.max(40, Math.round(position.y - componentSize(item).height / 2));
    }
  }

  openArrayEditor(direction: 'input' | 'output' | 'lamp'): void {
    if (this.running) {
      this.showToast('Stop the simulation before adding components.');
      return;
    }
    this.arrayIndexes = '0, 1, 2, 3';
    this.arrayResizeTarget = null;
    this.arrayEditor = direction;
  }

  /** Reopens the array dialog to change the indexes (and so the size) of a placed array. */
  openArrayResize(item: CircuitComponent): void {
    const kind = arrayKind(item);
    if (!kind) return;
    if (this.running) {
      this.showToast('Stop the simulation before changing the array.');
      return;
    }
    this.arrayIndexes = arrayIndexesOf(item).join(', ');
    this.arrayResizeTarget = item;
    this.arrayEditor = kind;
  }

  readonly arrayKind = arrayKind;

  closeArrayEditor(): void {
    this.arrayEditor = null;
    this.arrayResizeTarget = null;
  }

  addArrayComponent(): void {
    const direction = this.arrayEditor;
    if (!direction) return;
    if (this.running) {
      this.showToast('Stop the simulation before adding components.');
      return;
    }
    const indexes = parseArrayIndexes(this.arrayIndexes);
    if (!indexes) {
      this.showToast('Enter 2 to 32 distinct non-negative integer indexes, separated by commas.');
      return;
    }
    const definition = arrayDefinition(direction, indexes);
    if (!isCustomDefinition(definition)) {
      this.showToast('The array component could not be created.');
      return;
    }
    const target = this.arrayResizeTarget;
    this.closeArrayEditor();
    if (target) this.resizeArray(target, definition);
    else this.addCustomComponent(definition);
  }

  // Replaces a placed array's definition (see resizeArray in arrays.ts) and says what happened.
  private resizeArray(item: CircuitComponent, definition: CustomDefinition): void {
    const result = resizeArray(item, definition, this.components, this.wires);
    if (!result) return;
    this.components = result.components;
    this.wires = result.wires;
    const { removed, count } = result;
    this.showToast(removed
      ? `The array now has ${count} terminals; ${removed} connection${removed === 1 ? '' : 's'} to removed indexes ${removed === 1 ? 'was' : 'were'} deleted.`
      : `The array now has ${count} terminals.`);
  }


  /** Adds a 7-segment digit: seven lamps (segments a-g, grouped as seg0-seg6) sharing V-. */
  addSevenSegment(): void {
    if (this.running) {
      this.showToast('Stop the simulation before adding components.');
      return;
    }
    this.addCustomComponent(sevenSegmentDefinition());
  }

  private internalLampOn(item: CircuitComponent, lampId: string): boolean {
    let prefix = '\u0000custom:';
    while (this.components.some((component) => component.id.startsWith(prefix))) prefix += ':';
    return this.running && !!this.internalItems.get(prefix + JSON.stringify([item.id, lampId]))?.energized;
  }

  /** Whether segment (a-g) of a 7-segment digit is lit. */
  sevenSegmentLit(item: CircuitComponent, segment: string): boolean {
    const index = SEVEN_SEGMENTS.indexOf(segment);
    const port = item.custom?.sevenSegment &&
      item.custom.ports.find((entry) => entry.groupName === 'seg' && entry.groupIndex === index);
    return !!port && this.internalLampOn(item, port.endpoint.id);
  }

  /** The lit segments of a 7-segment digit, for its accessible label. */
  sevenSegmentLabel(item: CircuitComponent): string {
    const lit = SEVEN_SEGMENTS.filter((segment) => this.sevenSegmentLit(item, segment)).join('');
    return lit ? `Segments ${lit} lit` : 'Digit off';
  }

  lampArrayIndicators(item: CircuitComponent): { index: number; energized: boolean }[] {
    if (!item.custom?.lampArray) return [];
    return lampArrayPorts(item.custom).map((port) => ({
        index: port.groupIndex!,
        energized: this.internalLampOn(item, port.endpoint.id),
      }));
  }

  startCustomLibraryDrag(event: DragEvent, definition: CustomDefinition): void {
    event.dataTransfer?.setData('application/x-relay-component', definition.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
  }

  dropCustomComponent(event: DragEvent): void {
    const id = event.dataTransfer?.getData('application/x-relay-component');
    const definition = this.customLibrary.find((entry) => entry.id === id);
    if (!definition) return;
    event.preventDefault();
    this.addCustomComponent(definition, this.pointerPosition(event));
  }

  allowCustomDrop(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('application/x-relay-component')) event.preventDefault();
  }

  setTool(tool: ToolMode): void {
    this.tool = tool;
    this.connectingFrom = null;
  }

  componentClick(event: MouseEvent, item: CircuitComponent): void {
    if ((event.target as HTMLElement).closest('.terminal')) return;
    event.stopPropagation();
    if (this.running && item.type === 'switch') {
      item.on = !item.on;
      this.calculateSimulation();
      return;
    }

    if (this.tool !== 'wire') this.selected = { kind: 'component', id: item.id };
  }

  pressPushButton(event: PointerEvent, item: CircuitComponent): void {
    const target = event.target;
    if (!this.running || !isPushButton(item.type) ||
        (target instanceof HTMLElement && target.closest('.terminal, .power-marker'))) return;
    event.stopPropagation();
    if (!item.on) {
      item.on = true;
      this.calculateSimulation();
    }
  }

  releasePushButton(item: CircuitComponent): void {
    if (!isPushButton(item.type) || !item.on) return;
    item.on = false;
    if (this.running) this.calculateSimulation();
  }

  toggleSwitch(item: CircuitComponent): void {
    if (!this.running || item.type !== 'switch') return;
    item.on = !item.on;
    this.calculateSimulation();
  }

  startDrag(event: PointerEvent, item: CircuitComponent): void {
    if ((event.target as HTMLElement).closest('.terminal, .power-marker') || this.tool === 'wire' || this.running || event.button !== 0) return;
    event.preventDefault();
    const rect = this.canvasRef?.nativeElement.getBoundingClientRect();
    if (!rect) return;
    this.dragState = {
      item,
      offsetX: (event.clientX - rect.left) * 100 / this.zoom - item.x,
      offsetY: (event.clientY - rect.top) * 100 / this.zoom - item.y,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.selected = { kind: 'component', id: item.id };
  }

  @HostListener('document:pointermove', ['$event'])
  onCanvasPointerMove(event: PointerEvent): void {
    if (this.terminalDrag?.pointerId === event.pointerId) {
      this.terminalDrag.pointer = this.pointerPosition(event);
    }
    if (!this.dragState) return;
    const rect = this.canvasRef?.nativeElement.getBoundingClientRect();
    if (!rect) return;
    this.dragState.item.x = Math.max(12, Math.round((event.clientX - rect.left) * 100 / this.zoom - this.dragState.offsetX));
    this.dragState.item.y = Math.max(40, Math.round((event.clientY - rect.top) * 100 / this.zoom - this.dragState.offsetY));
  }

  onCanvasPointerUp(): void {
    this.dragState = null;
  }

  handleTerminal(event: MouseEvent, item: CircuitComponent, side: TerminalSide): void {
    event.stopPropagation();
    if (this.running) {
      this.showToast('Stop the simulation before changing connections.');
      return;
    }
    if (this.tool !== 'wire') {
      this.selected = { kind: 'component', id: item.id };
      return;
    }
    const pin: WireEndpoint = { id: item.id, side };
    if (!this.connectingFrom) {
      this.connectingFrom = pin;
      this.showToast('Agora escolha o segundo terminal.');
      return;
    }
    this.connectTerminals(this.connectingFrom, pin);
  }

  startTerminalDrag(event: PointerEvent, item: CircuitComponent, side: TerminalSide): void {
    if (this.running || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.terminalDrag = {
      from: { id: item.id, side },
      pointerId: event.pointerId,
      pointer: this.pointerPosition(event),
    };
  }

  finishTerminalDrag(event: PointerEvent, item: CircuitComponent, side: TerminalSide): void {
    const drag = this.terminalDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.terminalDrag = null;
    const hitTarget = document.elementFromPoint?.(event.clientX, event.clientY);
    const terminalTarget = hitTarget?.closest<HTMLButtonElement>('.terminal');
    const componentTarget = terminalTarget?.closest<HTMLElement>('.component');
    const targetItem = componentTarget?.dataset['id']
      ? this.getComponent(componentTarget.dataset['id'])
      : item;
    const targetSide = (terminalTarget?.dataset['side'] as TerminalSide | undefined) ?? side;
    if (!targetItem || (drag.from.id === targetItem.id && drag.from.side === targetSide)) return;
    event.preventDefault();
    this.connectTerminals(drag.from, { id: targetItem.id, side: targetSide });
  }

  @HostListener('document:pointerup')
  clearTerminalDrag(): void {
    this.terminalDrag = null;
  }

  @HostListener('document:pointercancel')
  cancelTerminalDrag(): void {
    this.terminalDrag = null;
  }

  private connectTerminals(from: WireEndpoint, to: WireEndpoint): void {
    if (this.running) {
      this.showToast('Stop the simulation before changing connections.');
      return;
    }
    const result = checkConnection(from, to, this.components, this.wires);
    if (result.kind === 'group') this.pendingGroupConnection = result.pending;
    else if (result.kind === 'refused') this.showToast(result.message);
    else if (result.kind === 'new') this.wires = [...this.wires, { id: this.makeId('w'), from, to, energized: false }];
    this.connectingFrom = null;
  }


  chooseGroupMember(side: string): void {
    const pending = this.pendingGroupConnection;
    if (!pending || !pending.members.some((member) => member.side === side)) return;
    this.pendingGroupConnection = null;
    const member = { id: pending.group.id, side };
    const fromIsGroup = pending.from.id === pending.group.id && pending.from.side === pending.group.side;
    const from = fromIsGroup ? member : pending.from;
    const to = fromIsGroup ? pending.to : member;
    this.connectTerminals(from, to);
  }

  cancelGroupConnection(): void {
    this.pendingGroupConnection = null;
    this.connectingFrom = null;
  }

  private pointerPosition(event: MouseEvent): Point {
    const rect = this.canvasRef?.nativeElement.getBoundingClientRect();
    if (!rect) return { x: event.clientX, y: event.clientY };
    return {
      x: (event.clientX - rect.left) * 100 / this.zoom,
      y: (event.clientY - rect.top) * 100 / this.zoom,
    };
  }

  selectWire(event: MouseEvent, wire: CircuitWire): void {
    event.stopPropagation();
    if (this.tool !== 'wire') this.selected = { kind: 'wire', id: wire.id };
  }

  onCanvasClick(event: MouseEvent): void {
    if (event.target === event.currentTarget || event.target === this.wireLayerRef?.nativeElement) {
      this.selected = null;
      this.connectingFrom = null;
    }
  }

  // Wires to a battery, a V-/V+ supply or a powered Input marker are drawn as markers, not as wires.
  private readonly markers = new MarkerConnections(this);
  powerConnection(wire: CircuitWire): PowerConnection | undefined { return this.markers.powerConnection(wire); }
  powerConnections(item: CircuitComponent, side: TerminalSide): PowerConnection[] { return this.markers.powerConnections(item, side); }
  inputConnection(wire: CircuitWire): InputConnection | undefined { return this.markers.inputConnection(wire); }
  inputConnections(item: CircuitComponent, side: TerminalSide): InputConnection[] { return this.markers.inputConnections(item, side); }
  hiddenConnection(wire: CircuitWire): boolean { return this.markers.hiddenConnection(wire); }

  wirePath(wire: CircuitWire): string {
    return this.router.route(wire).path;
  }

  wireBlocked(wire: CircuitWire): boolean {
    return this.router.route(wire).blocked;
  }









  // Where a pin's markers attach: the pin itself, or for a relay hole the side edge its wire leaves by.
  pinEdgeX(item: CircuitComponent, pin: TerminalPin): number {
    return item.type !== 'relay_spdt' ? pin.x : pinOnLeft(item, pin) ? 0 : RELAY_WIDTH;
  }

  runSimulation(): void {
    this.running = !this.running;
    if (this.running) {
      track('simulate');
      this.refreshSimulationGraph();
      this.startClockTimers();
    } else {
      this.stopClockTimers();
      this.internalItems.clear();
    }
    this.calculateSimulation();
    if (this.running && !this.simulationItems.some((item) => item.type === 'battery')) {
      this.showToast('Add a battery to test continuity.');
    }
  }

  updateClockInterval(event: Event, item: CircuitComponent): void {
    if (item.type !== 'clock') return;
    const intervalMs = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(intervalMs)) return;
    item.intervalMs = Math.max(100, Math.min(5000, Math.round(intervalMs)));
    if (this.running) {
      this.clocks.stop(item.id);
      this.clocks.start(item);
    }
  }

  setRelayDelayMultiplier(event: Event): void {
    const value = Number((event.target as HTMLSelectElement).value);
    if (!isRelayDelayMultiplier(value)) {
      this.showToast('Invalid delay multiplier.');
      return;
    }
    if (value === this.relayDelayMultiplier) return;
    const now = this.relays.now();
    this.relayDelayMultiplier = value;
    for (const [id, transition] of [...this.relays.transitions]) {
      const progress = Math.min(1, Math.max(0, (now - transition.startedAt) / transition.duration));
      this.relays.schedule(id, transition.target, progress);
    }
  }

  saveProject(): void {
    let project: ProjectFile;
    try {
      project = projectFile(this.components, this.wires, this.projectName, this.relayDelayMultiplier);
    } catch {
      this.showToast('The circuit could not be saved or exported.');
      return;
    }
    let savedLocally = true;
    try {
      localStorage.setItem('rele-lab-project', JSON.stringify(project));
    } catch {
      savedLocally = false;
    }
    try {
      this.downloadProject(project);
      this.showToast(savedLocally ? 'Circuit saved and exported.' : 'Circuit exported; it could not be saved in the browser.');
    } catch {
      this.showToast(savedLocally ? 'Circuit saved in the browser, but the file could not be exported.' : 'The circuit could not be saved or exported.');
    }
  }

  importProject(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    file.text().then((text) => {
      try {
        const value: unknown = JSON.parse(text);
        if (!this.applyProject(value)) {
          this.showToast('The file does not contain a valid project.');
          return;
        }
        this.showProjectLoaded('Project imported.');
      } catch {
        this.showToast('The project file could not be read.');
      }
    }).catch(() => {
      this.showToast('The project file could not be read.');
    });
  }


  private downloadProject(project: ProjectFile): void {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'novo-circuito'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  newProject(): void {
    if ((this.components.length || this.wires.length) && !window.confirm('Delete all components and connections?')) return;
    this.stopClockTimers();
    this.relays.clear();
    this.internalItems.clear();
    this.components = [];
    this.wires = [];
    this.projectName = 'New circuit';
    this.selected = null;
    this.running = false;
    this.connectingFrom = null;
    this.setTool('select');
  }

  clearCanvas(): void {
    if (!this.components.length && !this.wires.length) return;
    if (!window.confirm('Delete all components and connections?')) return;
    this.stopClockTimers();
    this.relays.clear();
    this.internalItems.clear();
    this.components = [];
    this.wires = [];
    this.selected = null;
    this.running = false;
    this.connectingFrom = null;
  }

  deleteSelection(): void {
    if (!this.selected) return;
    if (this.selected.kind === 'component') {
      this.clocks.stop(this.selected.id);
      this.components = this.components.filter((item) => item.id !== this.selected?.id);
      this.wires = this.wires.filter((wire) => wire.from.id !== this.selected?.id && wire.to.id !== this.selected?.id);
    } else {
      this.wires = this.wires.filter((wire) => wire.id !== this.selected?.id);
    }
    this.selected = null;
    this.calculateSimulation();
  }

  undoWire(): void {
    if (!this.wires.length) {
      this.showToast('There are no connections to undo.');
      return;
    }
    this.wires = this.wires.slice(0, -1);
    this.selected = null;
    this.calculateSimulation();
  }

  rotateSelection(): void {
    const item = this.selectedComponent;
    if (!item) return;
    if (this.running) {
      this.showToast('Stop the simulation before rotating components.');
      return;
    }
    item.rotation = ((item.rotation ?? 0) + 90) % 360;
  }

  arrangeComponents(): void {
    if (this.running) {
      this.showToast('Stop the simulation before arranging components.');
      return;
    }
    if (!this.components.length) {
      this.showToast('Adicione componentes antes de organizar a bancada.');
      return;
    }

    const result = arrangeLayout(this.components, this.wires, (wire) => this.hiddenConnection(wire));
    if (typeof result === 'string') {
      this.showToast(result);
      return;
    }
    const { layout, rotations } = result;
    for (const item of this.components) {
      const point = layout.get(item.id)!;
      const { width, height: componentHeight } = componentSize(item);
      item.x = Math.round(point.x - width / 2);
      item.y = Math.round(point.y - componentHeight / 2);
      item.rotation = rotations.get(item.id);
    }
    this.showToast('Components arranged: inputs on the left and outputs on the right.');
  }

 
 
  fetchExample(file: string): Promise<void> {
    const examples: Record<string, unknown> = {
      'full-adder.json': fullAdderExample,
      'logic-gates.json': logicGatesExample,
      'alu-74181.json': alu74181Example,
      'latch-memory.json': latchMemoryExample,
      'counter.json': counterExample,
      'cpu-fibonacci.json': fibonacciExample,
      'relay-lamp.json': relayLampExample,
    };
    return Promise.resolve(examples[file]).then((value) => {
        if (value === undefined) throw new Error(`Unknown example: ${file}`);
        if (!this.applyProject(value)) {
          this.showToast(`The ${file} example is not valid.`);
          return;
        }
        this.showProjectLoaded(`Exemplo ${file} carregado.`);
      })
      .catch(() => {
        this.showToast(`The ${file} example could not be loaded.`);
      });
  }

  showHelp(): void {
    this.showToast('Add components, connect terminals, press R to rotate, and Simulate to test.');
  }

  changeZoom(amount: number): void {
    this.zoom = Math.max(20, Math.min(140, this.zoom + amount));
  }

  fitToView(): void {
    const wrap = this.canvasWrapRef?.nativeElement;
    if (!wrap || !this.components.length) {
      this.zoom = 100;
      wrap?.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
      return;
    }
    const bounds = this.components.map((item) => componentBounds(item));
    const minX = Math.min(...bounds.map((box) => box.left));
    const minY = Math.min(...bounds.map((box) => box.top));
    const maxX = Math.max(...bounds.map((box) => box.right));
    const maxY = Math.max(...bounds.map((box) => box.bottom));
    const fit = Math.floor(Math.min(wrap.clientWidth / (maxX - minX + 80), wrap.clientHeight / (maxY - minY + 80)) * 100);
    this.zoom = Math.max(20, Math.min(115, fit));
    this.changeDetector.detectChanges();
    wrap.scrollTo({ left: Math.max(0, (minX - 40) * this.zoom / 100),
      top: Math.max(0, (minY - 40) * this.zoom / 100), behavior: 'smooth' });
  }

  // The expanded graph only depends on the layout, so a recompute (one per relay step) reuses it
  // until a component, a wire or a definition changes, or the internal state is reset.
  private simulationGraphKey: unknown[] = [];
  private simulationGraphInternalCount = -1;

  private simulationLayoutKey(): unknown[] {
    const key: unknown[] = [this.components.length, this.wires.length];
    for (const item of this.components) key.push(item, item.id, item.type, item.custom);
    for (const wire of this.wires) key.push(wire, wire.from.id, wire.from.side, wire.to.id, wire.to.side);
    return key;
  }

  private refreshSimulationGraph(): void {
    const key = this.simulationLayoutKey();
    if (this.simulationGraphInternalCount === this.internalItems.size &&
        key.length === this.simulationGraphKey.length && key.every((value, index) => value === this.simulationGraphKey[index])) {
      for (const wire of this.simulationWires) wire.energized = false;
      return;
    }
    const { items, wires, bridges, scopes, dropped } = expandCircuit(this.components, this.wires, this.internalItems);
    for (const id of dropped) this.clocks.stop(id);
    this.simulationItems = items;
    this.simulationWires = wires;
    this.simulationBridges = bridges;
    this.simulationScopes = scopes;
    this.simulationGraphKey = key;
    this.simulationGraphInternalCount = this.internalItems.size;
  }

  private calculateSimulation(): void {
    this.wires.forEach((wire) => { wire.energized = false; });
    if (!this.running) {
      this.relays.clear();
      this.components.forEach((item) => { item.energized = false; });
      return;
    }

    this.refreshSimulationGraph();
    const items = this.simulationItems;
    const network = this.simulationNetworkFor();
    if (!network.batteries.length) {
      const relays = items.filter((item) => item.type === 'relay' || item.type === 'relay_spdt');
      const relayIds = new Set(relays.map((item) => item.id));
      for (const id of this.relays.transitions.keys()) {
        if (!relayIds.has(id)) this.relays.cancel(id);
      }
      for (const item of items) {
        if (item.type !== 'relay' && item.type !== 'relay_spdt') item.energized = false;
        else if (!item.energized) this.relays.cancel(item.id);
        else if (this.relays.transitions.get(item.id)?.target !== false) this.relays.schedule(item.id, false);
      }
      return;
    }

    const { isLoadEnergized, poweredNetworks, root } = solveNetwork(network);
    const relayIds = new Set(network.coils.map((coil) => coil.item.id));
    for (const id of this.relays.transitions.keys()) {
      if (!relayIds.has(id)) this.relays.cancel(id);
    }
    for (const { item, a, b } of network.coils) {
      const target = isLoadEnergized(a, b);
      if (target === item.energized) this.relays.cancel(item.id);
      else if (this.relays.transitions.get(item.id)?.target !== target) this.relays.schedule(item.id, target);
    }
    for (const { wire, net } of network.wires) wire.energized ||= poweredNetworks.has(root(net));
    for (const { item, a, b } of network.lamps) item.energized = isLoadEnergized(a, b);
  }

  // The static network (see buildNetwork), kept while the expanded graph is the same.
  private simulationNetwork: SimulationNetwork | null = null;

  private simulationNetworkFor(): SimulationNetwork {
    const cached = this.simulationNetwork;
    if (cached && cached.items === this.simulationItems && cached.simulationWires === this.simulationWires &&
        cached.bridges === this.simulationBridges) return cached;
    this.simulationNetwork = buildNetwork(this.simulationItems, this.simulationWires, this.simulationBridges, this.simulationScopes);
    return this.simulationNetwork;
  }

  private playRelaySound(open: boolean): void {
    const audio = open ? this.relayOpenAudio : this.relayCloseAudio;
    audio.currentTime = 0;
    const playback = audio.play();
    if (playback) void playback.catch(() => undefined);
  }

  private coilSwaps(): Set<string> {
    const layout = JSON.stringify([
      this.components.map((item) => [item.id, item.type, item.x, item.y, item.rotation,
        item.custom ? customPins(item.custom).map((pin) => [pin.side, pin.direction]) : null]),
      this.wires.map((wire) => [wire.id, wire.from.id, wire.from.side, wire.to.id, wire.to.side]),
    ]);
    if (layout === this.coilLayout) return this.swappedCoils;

    const swapped = chooseCoilSwaps(this.components, this.wires.filter((wire) => !this.hiddenConnection(wire)));
    this.coilLayout = layout;
    this.swappedCoils = swapped;
    return swapped;
  }






  ngDoCheck(): void {
    this.router.beginCheck();
  }

  ngAfterViewChecked(): void {
    this.router.endCheck();
  }








  readonly componentSize = componentSize;
  readonly pinOnLeft = pinOnLeft;

  getComponent(id: string): CircuitComponent | undefined {
    return this.components.find((item) => item.id === id);
  }

  private createComponent(type: ComponentType, x: number, y: number, label: string): CircuitComponent {
    return { id: this.makeId('c'), type, x, y, label, on: false, energized: false, rotation: 0 };
  }

  private makeId(prefix: 'c' | 'w'): string {
    return `${prefix}-${this.idCounter++}`;
  }

  private showToast(message: string): void {
    this.toastMessage = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.toastMessage = ''; }, 2300);
  }

  private showProjectLoaded(message: string): void {
    this.showToast(this.customLibraryReadFailed
      ? `${message} The component library could not be read; newly loaded components will not be saved.`
      : this.customLibraryDirty
        ? `${message} Imported components could not be saved to the browser.`
        : message);
  }

  private loadProject(): boolean {
    try {
      const raw = localStorage.getItem('rele-lab-project');
      if (!raw) return false;
      const value: unknown = JSON.parse(raw);
      return this.applyProject(value);
    } catch {
      this.showToast('The saved project could not be read.');
      return false;
    }
  }

  private loadCustomLibrary(): void {
    try {
      const raw = localStorage.getItem('rele-lab-components');
      if (!raw) return;
      const library = readLibrary(JSON.parse(raw));
      if (library) {
        this.customLibrary = library;
        return;
      }
      this.customLibraryReadFailed = true;
      this.showToast('The saved component library is invalid.');
    } catch {
      this.customLibraryReadFailed = true;
      this.showToast('The saved component library could not be read.');
    }
  }


  private saveCustomLibrary(library: CustomDefinition[]): void {
    localStorage.setItem('rele-lab-components', JSON.stringify(storedLibrary(library)));
  }


  private registerProjectComponents(components: CircuitComponent[]): void {
    const { library, added } = withProjectDefinitions(this.customLibrary, components);
    if (added) this.customLibraryDirty = true;
    this.customLibrary = library;
    if (!this.customLibraryDirty || this.customLibraryReadFailed) return;
    try {
      this.saveCustomLibrary(library);
      this.customLibraryDirty = false;
    } catch {
      this.customLibraryDirty = true;
    }
  }


  private applyProject(value: unknown): boolean {
    if (this.circuitTabs.length) return false;
    const project = readProject(value);
    if (!project) return false;
    const { components: loadedComponents, wires: loadedWires } = project;
    this.stopClockTimers();
    this.relays.clear();
    this.internalItems.clear();
    this.running = false;
    this.components = loadedComponents;
    this.wires = loadedWires;
    this.selected = null;
    this.connectingFrom = null;
    if (project.name !== undefined) this.projectName = project.name;
    if (project.relayDelayMultiplier) this.relayDelayMultiplier = project.relayDelayMultiplier;
    this.registerProjectComponents(loadedComponents);
    const idsFromProject = [...this.components.map((item) => item.id), ...this.wires.map((wire) => wire.id)]
      .map((id) => Number(id.split('-').pop()))
      .filter(Number.isFinite);
    if (idsFromProject.length) this.idCounter = Math.max(this.idCounter, ...idsFromProject.map((id) => id + 1));
    this.changeDetector.markForCheck();
    return true;
  }

  private startClockTimers(): void {
    this.simulationItems.filter((item) => item.type === 'clock').forEach((item) => this.clocks.start(item));
  }

  private stopClockTimers(): void {
    this.clocks.stopAll();
    this.simulationItems.filter((item) => item.type === 'clock').forEach((item) => { item.on = false; });
  }

}
