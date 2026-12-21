import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { App } from './app';
import { By } from '@angular/platform-browser';
import { TruthTableDialog } from './truth-table-dialog';
import aluExample from '../../public/alu.json';

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('rele-lab-project');
    localStorage.removeItem('rele-lab-components');
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => vi.useRealTimers());

  it('routes connections in the enlarged workbench and scales its scrollable area', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 2200, y: 1600, label: 'S', on: false, energized: false },
      { id: 'obstacle', type: 'relay_spdt', x: 2450, y: 1600, label: 'R', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 2700, y: 1600, label: 'L', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 's', side: 'right' }, to: { id: 'l', side: 'left' }, energized: false }];
    fixture.detectChanges();
    expect(app.wirePath(app.wires[0])).not.toBe('');
    expect(app.wireBlocked(app.wires[0])).toBe(false);
    expect(fixture.nativeElement.querySelector('.wires').getAttribute('viewBox')).toBe('0 0 5600 3400');
    const zoomOut = fixture.nativeElement.querySelector('[aria-label="Reduzir zoom"]') as HTMLButtonElement;
    for (let i = 0; i < 3; i++) {
      zoomOut.click();
      fixture.detectChanges();
    }
    const size = fixture.nativeElement.querySelector('.canvas-size') as HTMLElement;
    expect(size.style.width).toBe('3920px');
    expect(size.style.height).toBe('2380px');
    fixture.destroy();
  });

  it('grows the drawing area to hold components past its default size, and zooms out to 20%', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [{ id: 's', type: 'switch', x: 8360, y: 3210, label: 'S', on: false, energized: false }];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.wires').getAttribute('viewBox')).toBe('0 0 9200 4200');
    const zoomOut = fixture.nativeElement.querySelector('[aria-label="Reduzir zoom"]') as HTMLButtonElement;
    for (let i = 0; i < 10; i++) {
      zoomOut.click();
      fixture.detectChanges();
    }
    expect(app.zoom).toBe(20);
    expect((fixture.nativeElement.querySelector('.canvas-size') as HTMLElement).style.width).toBe('1840px');
    fixture.destroy();
  });

  it('fits components located far from the origin into view', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [{ id: 's', type: 'switch', x: 4000, y: 2500, label: 'S', on: false, energized: false }];
    fixture.detectChanges();
    const wrap = fixture.nativeElement.querySelector('.canvas-wrap') as HTMLElement;
    Object.defineProperties(wrap, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    const scroll = vi.fn();
    wrap.scrollTo = scroll;
    app.fitToView();
    expect(app.zoom).toBe(115);
    expect((fixture.nativeElement.querySelector('.canvas-size') as HTMLElement).style.width).toBe('6440px');
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({
      left: expect.any(Number), top: expect.any(Number),
    }));
    expect(scroll.mock.calls[0][0].left).toBeGreaterThan(4000);
    expect(scroll.mock.calls[0][0].top).toBeGreaterThan(2500);
    fixture.destroy();
  });

  const timedRelayCircuit = () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      { id: 's', type: 'switch', x: 0, y: 0, label: 'S', on: false, energized: false },
      { id: 'r', type: 'relay_spdt', x: 0, y: 0, label: 'R', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 0, y: 0, label: 'L', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w1', from: { id: 'b', side: 'right' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'w2', from: { id: 's', side: 'right' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'w3', from: { id: 'r', side: 'A2' }, to: { id: 'b', side: 'left' }, energized: false },
      { id: 'w4', from: { id: 'b', side: 'right' }, to: { id: 'r', side: 'COM' }, energized: false },
      { id: 'w5', from: { id: 'r', side: 'NO' }, to: { id: 'l', side: 'left' }, energized: false },
      { id: 'w6', from: { id: 'l', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
    ];
    return { fixture, app, switchItem: app.components[1], relay: app.components[2], lamp: app.components[3] };
  };

  /** Every component id: the selection the custom component dialog starts with. */
  const everyComponent = (app: App) => new Set(app.components.map((item) => item.id));

  const addMarkers = (
    app: App,
    targetId: string,
    ports: { side: string; direction: 'input' | 'output'; name: string }[],
    prefix = 'marker',
  ) => ports.map((port, index) => {
    const id = `${prefix}-${index}`;
    app.components.push({ id, type: port.direction, x: 0, y: 0, label: port.name, on: false, energized: false });
    app.wires.push({
      id: `wire-${id}`,
      from: { id, side: port.direction === 'input' ? 'right' : 'left' },
      to: { id: targetId, side: port.side },
      energized: false,
    });
    return id;
  });

  const savedDefinition = (id: string, name: string) => ({
    id,
    name,
    components: [{ id: 'input', type: 'input' as const, x: 0, y: 0, label: 'In', on: false, energized: false }],
    wires: [],
    ports: [{ id: 'port-0', name: 'In', direction: 'input' as const, endpoint: { id: 'input', side: 'right' } }],
  });

  it('lights the 7-segment digit segments fed through its seg group', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    (fixture.nativeElement.querySelector('[aria-label="Add 7-segment digit"]') as HTMLButtonElement).click();
    const digit = app.selectedComponent!;
    expect(app.getPins(digit).map((pin) => pin.name)).toEqual(['seg [7]', 'V-']);
    expect(app.arrayKind(digit)).toBeNull();
    app.openArrayEditor('input');
    app.arrayIndexes = '0, 1, 2, 3, 4, 5, 6';
    app.addArrayComponent();
    const outputs = app.selectedComponent!;
    const segments = [0, 1, 2, 3, 4, 5, 6];
    app.components.push(
      { id: 'b', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      ...segments.map((index) => ({
        id: `s${index}`, type: 'switch' as const, x: 0, y: 0, label: `S${index}`, on: false, energized: false,
      })),
    );
    app.wires = segments.flatMap((index) => [
      { id: `power-${index}`, from: { id: 'b', side: 'right' }, to: { id: `s${index}`, side: 'left' }, energized: false },
      { id: `signal-${index}`, from: { id: `s${index}`, side: 'right' }, to: { id: outputs.id, side: `input-port-${index}` }, energized: false },
    ]);
    app.wires.push({ id: 'return', from: { id: 'b', side: 'left' }, to: { id: digit.id, side: 'return' }, energized: false });
    app.wires.push({ id: 'bus', from: { id: outputs.id, side: 'group:output:bus' }, to: { id: digit.id, side: 'group:input:seg' }, energized: false });
    const label = (): string | null => {
      (app as unknown as { changeDetector: { markForCheck(): void } }).changeDetector.markForCheck();
      fixture.detectChanges();
      return (fixture.nativeElement.querySelector('.seven-segment-digit') as SVGElement).getAttribute('aria-label');
    };
    expect(label()).toBe('Digit off');
    app.runSimulation();
    expect(label()).toBe('Digit off');
    app.toggleSwitch(app.getComponent('s1')!);
    app.toggleSwitch(app.getComponent('s2')!);
    expect(label()).toBe('Segments bc lit');
    expect(app.sevenSegmentLit(digit, 'b')).toBe(true);
    expect(app.sevenSegmentLit(digit, 'a')).toBe(false);
    app.runSimulation();
    expect(label()).toBe('Digit off');
    fixture.destroy();
  });

  it('displays independent lamp array inputs with a shared return and restores them', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    (fixture.nativeElement.querySelector('[aria-label="Add Lamp array"]') as HTMLButtonElement).click();
    app.arrayIndexes = '7, 0, 3';
    app.addArrayComponent();
    const lamps = app.selectedComponent!;
    expect(app.getPins(lamps).map((pin) => pin.name)).toEqual(['bus [3]', 'V-']);
    app.openArrayEditor('input');
    app.arrayIndexes = '0, 3, 7';
    app.addArrayComponent();
    const inputs = app.selectedComponent!;
    app.components.push(
      { id: 'b', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      ...[0, 3, 7].map((index) => ({
        id: `s${index}`, type: 'switch' as const, x: 0, y: 0, label: `S${index}`, on: false, energized: false,
      })),
    );
    app.wires = [0, 3, 7].flatMap((index, position) => [
      { id: `power-${index}`, from: { id: 'b', side: 'right' }, to: { id: `s${index}`, side: 'left' }, energized: false },
      { id: `signal-${index}`, from: { id: `s${index}`, side: 'right' }, to: { id: inputs.id, side: `input-port-${position}` }, energized: false },
    ]);
    app.wires.push({ id: 'return', from: { id: 'b', side: 'left' }, to: { id: lamps.id, side: 'return' }, energized: false });
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), inputs, 'group:output:bus');
    app.handleTerminal(new MouseEvent('click'), lamps, 'group:input:bus');
    expect(app.wires).toHaveLength(8);
    app.runSimulation();
    app.toggleSwitch(app.getComponent('s0')!);
    app.toggleSwitch(app.getComponent('s7')!);
    fixture.detectChanges();
    expect(app.lampArrayIndicators(lamps).map((lamp) => lamp.energized)).toEqual([true, false, true]);
    expect([...fixture.nativeElement.querySelectorAll('.lamp-array-light')].map((element) => (element as HTMLElement).getAttribute('aria-label')))
      .toEqual(['Lamp 0 on', 'Lamp 3 off', 'Lamp 7 on']);
    app.runSimulation();
    expect(app.lampArrayIndicators(lamps).every((lamp) => !lamp.energized)).toBe(true);
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    const loaded = restored.componentInstance;
    const loadedLamps = loaded.getComponent(lamps.id)!;
    loaded.runSimulation();
    expect(loaded.lampArrayIndicators(loadedLamps).map((lamp) => lamp.energized)).toEqual([true, false, true]);
    loaded.runSimulation();
    loaded.wires = loaded.wires.filter((wire) => wire.id !== 'return');
    loaded.runSimulation();
    expect(loaded.lampArrayIndicators(loadedLamps).map((lamp) => lamp.energized)).toEqual([false, false, false]);
    restored.destroy();
    fixture.destroy();
  });

  it('changes the indexes of placed arrays, keeping the connections of the indexes that remain', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const eight = '0, 1, 2, 3, 4, 5, 6, 7';
    app.openArrayEditor('lamp');
    app.arrayIndexes = eight;
    app.addArrayComponent();
    const lamps = app.selectedComponent!;
    app.openArrayEditor('input');
    app.arrayIndexes = eight;
    app.addArrayComponent();
    const inputs = app.selectedComponent!;
    app.components.push(
      { id: 'b', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
        id: `s${index}`, type: 'switch' as const, x: 0, y: 0, label: `S${index}`, on: index % 2 === 1, energized: false,
      })),
    );
    app.wires = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((index) => [
      { id: `power-${index}`, from: { id: 'b', side: 'right' }, to: { id: `s${index}`, side: 'left' }, energized: false },
      { id: `signal-${index}`, from: { id: `s${index}`, side: 'right' }, to: { id: inputs.id, side: `input-port-${index}` }, energized: false },
    ]);
    app.wires.push(
      { id: 'return', from: { id: 'b', side: 'left' }, to: { id: lamps.id, side: 'return' }, energized: false },
      { id: 'bus', from: { id: inputs.id, side: 'group:output:bus' }, to: { id: lamps.id, side: 'group:input:bus' }, energized: false },
    );

    // the lamp array shrinks to 4 lamps: its return stays, the 8-member bus no longer fits it
    app.selected = { kind: 'component', id: lamps.id };
    (fixture.nativeElement.querySelector('[aria-label="Select"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const button = [...fixture.nativeElement.querySelectorAll('button')]
      .find((element) => (element as HTMLElement).textContent?.trim() === 'Change indexes') as HTMLButtonElement;
    button.click();
    expect(app.arrayEditor).toBe('lamp');
    expect(app.arrayIndexes).toBe(eight);
    app.arrayIndexes = '0, 1, 2, 3';
    app.addArrayComponent();
    expect(app.arrayEditor).toBeNull();
    expect(app.lampArrayIndicators(app.getComponent(lamps.id)!).map((lamp) => lamp.index)).toEqual([0, 1, 2, 3]);
    expect(app.wires.map((wire) => wire.id)).toContain('return');
    expect(app.wires.map((wire) => wire.id)).not.toContain('bus');

    // the input array shrinks too: indexes 0..3 keep their switches
    app.openArrayResize(app.getComponent(inputs.id)!);
    expect(app.arrayIndexes).toBe(eight);
    app.arrayIndexes = '0, 1, 2, 3';
    app.addArrayComponent();
    expect(app.wires.filter((wire) => wire.id.startsWith('signal-')).map((wire) => wire.id))
      .toEqual(['signal-0', 'signal-1', 'signal-2', 'signal-3']);
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), app.getComponent(inputs.id)!, 'group:output:bus');
    app.handleTerminal(new MouseEvent('click'), app.getComponent(lamps.id)!, 'group:input:bus');
    app.runSimulation();
    expect(app.lampArrayIndicators(app.getComponent(lamps.id)!).map((lamp) => lamp.energized)).toEqual([false, true, false, true]);
    app.runSimulation();

    // terminals are matched by index, not by position
    app.openArrayResize(app.getComponent(inputs.id)!);
    app.arrayIndexes = '2, 3, 4';
    app.addArrayComponent();
    expect(app.wires.filter((wire) => wire.id.startsWith('signal-')).map((wire) => [wire.id, wire.to.side]))
      .toEqual([['signal-2', 'input-port-0'], ['signal-3', 'input-port-1']]);
    fixture.destroy();
  });

  it('keeps battery networks distinct while marking powered and floating wires', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const supply = {
      id: 'supply', name: 'Supply',
      components: [{ id: 'battery', type: 'battery' as const, x: 0, y: 0, label: 'B', on: false, energized: false }],
      wires: [],
      ports: [
        { id: 'positive', name: '+', direction: 'output' as const, endpoint: { id: 'battery', side: 'right' } },
        { id: 'negative', name: '-', direction: 'output' as const, endpoint: { id: 'battery', side: 'left' } },
      ],
    };
    app.addCustomComponent(supply);
    const first = app.selectedComponent!;
    app.addCustomComponent(supply);
    const second = app.selectedComponent!;
    app.components.push(
      { id: 'own', type: 'lamp', x: 0, y: 0, label: 'Own', on: false, energized: false },
      { id: 'cross', type: 'lamp', x: 0, y: 0, label: 'Cross', on: false, energized: false },
      { id: 'switch', type: 'switch', x: 0, y: 0, label: 'S', on: false, energized: false },
      { id: 'fuse', type: 'fuse', x: 0, y: 0, label: 'F', on: false, energized: false },
    );
    app.wires = [
      { id: 'own-p', from: { id: first.id, side: 'positive' }, to: { id: 'own', side: 'left' }, energized: false },
      { id: 'own-n', from: { id: first.id, side: 'negative' }, to: { id: 'own', side: 'right' }, energized: false },
      { id: 'cross-p', from: { id: first.id, side: 'positive' }, to: { id: 'cross', side: 'left' }, energized: false },
      { id: 'cross-n', from: { id: second.id, side: 'negative' }, to: { id: 'cross', side: 'right' }, energized: false },
      { id: 'floating', from: { id: 'switch', side: 'right' }, to: { id: 'fuse', side: 'left' }, energized: false },
    ];
    app.runSimulation();
    expect(app.getComponent('own')!.energized).toBe(true);
    expect(app.getComponent('cross')!.energized).toBe(false);
    expect(app.wires.map((wire) => wire.energized)).toEqual([true, true, true, true, false]);
    app.runSimulation();
    app.wires.push({ id: 'shared-return', from: { id: first.id, side: 'negative' },
      to: { id: second.id, side: 'negative' }, energized: false });
    app.runSimulation();
    expect(app.getComponent('cross')!.energized).toBe(true);
    fixture.destroy();
  });

  it('exposes selected arrays as grouped ports in a new component and simulates them after reload', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.openArrayEditor('input');
    app.arrayIndexes = '0, 3, 7';
    app.addArrayComponent();
    const inputArray = app.selectedComponent!;
    inputArray.label = 's';
    app.openArrayEditor('output');
    app.arrayIndexes = '0, 3, 7';
    app.addArrayComponent();
    const outputArray = app.selectedComponent!;
    outputArray.label = 'r';
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), inputArray, 'group:output:bus');
    app.handleTerminal(new MouseEvent('click'), outputArray, 'group:input:bus');
    app.projectName = 'Complex';
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, everyComponent(app));
    expect(app.customLibrary).toHaveLength(1);
    const definition = app.customLibrary[0];
    expect(definition.ports).toHaveLength(6);
    expect(definition.ports.map((port) => port.groupIndex)).toEqual([0, 3, 7, 0, 3, 7]);
    app.components = [];
    app.wires = [];
    app.addCustomComponent(definition);
    const box = app.selectedComponent!;
    expect(app.getPins(box).map((pin) => pin.name)).toEqual(['s [3]', 'r [3]']);
    app.openArrayEditor('input');
    app.arrayIndexes = '0, 3, 7';
    app.addArrayComponent();
    const source = app.selectedComponent!;
    app.openArrayEditor('output');
    app.arrayIndexes = '0, 3, 7';
    app.addArrayComponent();
    const target = app.selectedComponent!;
    app.components.push(
      { id: 'b', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      ...[0, 1, 2].map((i) => ({ id: `s-${i}`, type: 'switch' as const, x: 0, y: 100 * i, label: `S${i}`, on: false, energized: false })),
      ...[0, 1, 2].map((i) => ({ id: `l-${i}`, type: 'lamp' as const, x: 600, y: 100 * i, label: `L${i}`, on: false, energized: false })),
    );
    app.wires = [0, 1, 2].flatMap((i) => [
      { id: `power-${i}`, from: { id: 'b', side: 'right' }, to: { id: `s-${i}`, side: 'left' }, energized: false },
      { id: `switch-${i}`, from: { id: `s-${i}`, side: 'right' }, to: { id: source.id, side: `input-port-${i}` }, energized: false },
      { id: `lamp-${i}`, from: { id: target.id, side: `output-port-${i}` }, to: { id: `l-${i}`, side: 'left' }, energized: false },
      { id: `return-${i}`, from: { id: `l-${i}`, side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
    ]);
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), source, 'group:output:bus');
    app.handleTerminal(new MouseEvent('click'), box, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), box, 'group:output:r');
    app.handleTerminal(new MouseEvent('click'), target, 'group:input:bus');
    expect(app.wires).toHaveLength(14);
    app.runSimulation();
    app.toggleSwitch(app.getComponent('s-0')!);
    app.toggleSwitch(app.getComponent('s-2')!);
    expect([0, 1, 2].map((i) => app.getComponent(`l-${i}`)!.energized)).toEqual([true, false, true]);
    app.runSimulation();
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    const loadedBox = restored.componentInstance.components.find((item) => item.custom?.name === 'Complex')!;
    expect(restored.componentInstance.getPins(loadedBox).map((pin) => pin.name)).toEqual(['s [3]', 'r [3]']);
    restored.componentInstance.runSimulation();
    expect([0, 1, 2].map((i) => restored.componentInstance.getComponent(`l-${i}`)!.energized)).toEqual([true, false, true]);
    restored.destroy();
    app.editCustomDefinition(box);
    app.components.find((item) => item.label === 's')!.label = 'renamed';
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('connected terminal group has changed');
    fixture.destroy();
  });

  it('adds arrays while editing definitions and recognises previously saved arrays', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addCustomComponent(savedDefinition('editable', 'Editable'));
    app.editCustomDefinition(app.selectedComponent!);
    app.openArrayEditor('input');
    app.addArrayComponent();
    const array = app.selectedComponent!;
    array.label = 'signals';
    delete array.custom!.arrayDirection;
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).toBeNull();
    expect(app.getPins(app.components[0]).map((pin) => pin.name)).toEqual(['In', 'signals [4]']);
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.getPins(restored.componentInstance.components[0]).map((pin) => pin.name))
      .toEqual(['In', 'signals [4]']);
    restored.destroy();
    fixture.destroy();
  });

  it('requires distinct labels for arrays exposed in the same direction', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.openArrayEditor('input');
    app.addArrayComponent();
    app.openArrayEditor('input');
    app.addArrayComponent();
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, everyComponent(app));
    expect(app.customLibrary).toHaveLength(0);
    expect(app.toastMessage).toContain('distinct');
    app.components[1].label = 'Other';
    app.saveCustomComponent(app.projectName, everyComponent(app));
    expect(app.customLibrary).toHaveLength(1);
    fixture.destroy();
  });

  it('connects switches and lamps through input and output arrays and restores their independent signals', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    (fixture.nativeElement.querySelector('[aria-label="Add Input array"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#array-indexes') as HTMLInputElement).value).toBe('0, 1, 2, 3');
    (fixture.nativeElement.querySelector('.array-editor-actions button:last-child') as HTMLButtonElement).click();
    const inputArray = app.selectedComponent!;
    app.openArrayEditor('output');
    app.addArrayComponent();
    const outputArray = app.selectedComponent!;
    const marker = (id: string, type: 'input' | 'output', groupName: string, groupIndex: number) => ({
      id, type, x: 0, y: 0, label: id, on: false, energized: false, groupName, groupIndex,
    });
    const wire = (id: string, from: string, fromSide: string, to: string, toSide: string) => ({
      id, from: { id: from, side: fromSide }, to: { id: to, side: toSide }, energized: false,
    });
    const device = {
      id: 'grouped-device', name: 'Device',
      components: [0, 1, 2, 3].flatMap((i) => [marker(`s${i}`, 'input', 's', i), marker(`r${i}`, 'output', 'r', i)]),
      wires: [0, 1, 2, 3].map((i) => wire(`internal-${i}`, `s${i}`, 'right', `r${i}`, 'left')),
      ports: [0, 1, 2, 3].flatMap((i) => [
        { id: `s-${i}`, name: `s${i}`, direction: 'input' as const, endpoint: { id: `s${i}`, side: 'right' } },
        { id: `r-${i}`, name: `r${i}`, direction: 'output' as const, endpoint: { id: `r${i}`, side: 'left' } },
      ]),
    };
    app.addCustomComponent(device);
    const box = app.selectedComponent!;
    app.components.push(
      { id: 'battery', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      ...[0, 1, 2, 3].map((i) => ({ id: `switch-${i}`, type: 'switch' as const, x: 50, y: 100 + i * 100, label: `s${i}`, on: false, energized: false })),
      ...[0, 1, 2, 3].map((i) => ({ id: `lamp-${i}`, type: 'lamp' as const, x: 600, y: 100 + i * 100, label: `L${i}`, on: false, energized: false })),
    );
    app.wires = [0, 1, 2, 3].flatMap((i) => [
      wire(`power-${i}`, 'battery', 'right', `switch-${i}`, 'left'),
      wire(`return-${i}`, `lamp-${i}`, 'right', 'battery', 'left'),
    ]);
    app.setTool('wire');
    for (const i of [0, 1, 2, 3]) {
      app.handleTerminal(new MouseEvent('click'), app.getComponent(`switch-${i}`)!, 'right');
      app.handleTerminal(new MouseEvent('click'), inputArray, `input-port-${i}`);
      app.handleTerminal(new MouseEvent('click'), outputArray, `output-port-${i}`);
      app.handleTerminal(new MouseEvent('click'), app.getComponent(`lamp-${i}`)!, 'left');
    }
    app.handleTerminal(new MouseEvent('click'), inputArray, 'group:output:bus');
    app.handleTerminal(new MouseEvent('click'), box, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), box, 'group:output:r');
    app.handleTerminal(new MouseEvent('click'), outputArray, 'group:input:bus');
    expect(app.pendingGroupConnection).toBeNull();
    expect(app.wires).toHaveLength(18);
    expect(app.getPins(inputArray).filter((pin) => pin.x === 0).map((pin) => pin.name)).toEqual(['0', '1', '2', '3']);
    expect(app.getPins(outputArray).filter((pin) => pin.x === 176).map((pin) => pin.name)).toEqual(['0', '1', '2', '3']);
    app.runSimulation();
    app.toggleSwitch(app.getComponent('switch-0')!);
    app.toggleSwitch(app.getComponent('switch-2')!);
    expect([0, 1, 2, 3].map((i) => app.getComponent(`lamp-${i}`)!.energized)).toEqual([true, false, true, false]);
    app.runSimulation();
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.wires).toHaveLength(18);
    restored.componentInstance.runSimulation();
    expect([0, 1, 2, 3].map((i) => restored.componentInstance.getComponent(`lamp-${i}`)!.energized))
      .toEqual([true, false, true, false]);
    restored.destroy();
    const wrapper = {
      id: 'array-wrapper', name: 'Array wrapper',
      components: [
        { ...inputArray, id: 'array-in' }, { ...box, id: 'device' }, { ...outputArray, id: 'array-out' },
      ],
      wires: [
        wire('bus-in', 'array-in', 'group:output:bus', 'device', 'group:input:s'),
        wire('bus-out', 'device', 'group:output:r', 'array-out', 'group:input:bus'),
      ],
      ports: [0, 1, 2, 3].flatMap((i) => [
        { id: `in-${i}`, name: `in${i}`, direction: 'input' as const, endpoint: { id: 'array-in', side: `input-port-${i}` } },
        { id: `out-${i}`, name: `out${i}`, direction: 'output' as const, endpoint: { id: 'array-out', side: `output-port-${i}` } },
      ]),
    };
    app.components = app.components.filter((item) => item.type !== 'custom');
    app.wires = [0, 1, 2, 3].flatMap((i) => [
      wire(`power-${i}`, 'battery', 'right', `switch-${i}`, 'left'),
      wire(`return-${i}`, `lamp-${i}`, 'right', 'battery', 'left'),
    ]);
    app.addCustomComponent(wrapper);
    const wrapperBox = app.selectedComponent!;
    app.wires.push(...[0, 1, 2, 3].flatMap((i) => [
      wire(`switch-${i}`, `switch-${i}`, 'right', wrapperBox.id, `in-${i}`),
      wire(`lamp-${i}`, wrapperBox.id, `out-${i}`, `lamp-${i}`, 'left'),
    ]));
    app.saveProject();
    const nested = TestBed.createComponent(App);
    nested.detectChanges();
    nested.componentInstance.runSimulation();
    expect([0, 1, 2, 3].map((i) => nested.componentInstance.getComponent(`lamp-${i}`)!.energized))
      .toEqual([true, false, true, false]);
    nested.destroy();
    fixture.destroy();
  });

  it('validates array indexes and matches non-contiguous group indexes', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.openArrayEditor('input');
    for (const indexes of ['0', '0, 0', '1, -2', '1, 2.5', '1,', '1, 9007199254740992',
      Array.from({ length: 33 }, (_, i) => i).join(',')]) {
      app.arrayIndexes = indexes;
      app.addArrayComponent();
      expect(app.components).toHaveLength(0);
      expect(app.toastMessage).toContain('distinct non-negative integer indexes');
    }
    app.arrayIndexes = '7, 0, 3';
    app.addArrayComponent();
    const inputArray = app.selectedComponent!;
    app.openArrayEditor('output');
    app.arrayIndexes = '3, 7, 0';
    app.addArrayComponent();
    const outputArray = app.selectedComponent!;
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), inputArray, 'group:output:bus');
    app.handleTerminal(new MouseEvent('click'), outputArray, 'group:input:bus');
    expect(app.wires).toHaveLength(1);
    expect(app.getPins(inputArray).filter((pin) => pin.x === 0).map((pin) => pin.name)).toEqual(['0', '3', '7']);
    app.components.push(
      { id: 'b', type: 'battery', x: 0, y: 0, label: 'B', on: false, energized: false },
      { id: 's', type: 'switch', x: 0, y: 0, label: 'S', on: false, energized: false },
      { id: 'seven', type: 'lamp', x: 0, y: 0, label: 'L7', on: false, energized: false },
      { id: 'zero', type: 'lamp', x: 0, y: 0, label: 'L0', on: false, energized: false },
    );
    app.wires.push(
      { id: 'p', from: { id: 'b', side: 'right' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'i', from: { id: 's', side: 'right' }, to: { id: inputArray.id, side: 'input-port-2' }, energized: false },
      { id: 'o7', from: { id: outputArray.id, side: 'output-port-2' }, to: { id: 'seven', side: 'left' }, energized: false },
      { id: 'o0', from: { id: outputArray.id, side: 'output-port-0' }, to: { id: 'zero', side: 'left' }, energized: false },
      { id: 'n7', from: { id: 'seven', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
      { id: 'n0', from: { id: 'zero', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
    );
    app.runSimulation();
    app.toggleSwitch(app.getComponent('s')!);
    expect([app.getComponent('seven')!.energized, app.getComponent('zero')!.energized]).toEqual([true, false]);
    fixture.destroy();
  });

  it('connects switches to individual group members, simulates them independently and restores the wires', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const marker = (id: string, type: 'input' | 'output', groupIndex?: number) => ({
      id, type, x: 0, y: 0, label: id, on: false, energized: false,
      ...(groupIndex === undefined ? {} : { groupName: 's', groupIndex }),
    });
    const wire = (id: string, from: string, fromSide: string, to: string, toSide: string) => ({
      id, from: { id: from, side: fromSide }, to: { id: to, side: toSide }, energized: false,
    });
    const definition = {
      id: 'grouped-switches', name: 'Grouped',
      components: [
        ...[3, 1, 0, 2].map((i) => marker(`s${i}`, 'input', i)),
        ...[0, 1, 2, 3].map((i) => marker(`out${i}`, 'output')),
      ],
      wires: [0, 1, 2, 3].map((i) => wire(`internal-${i}`, `s${i}`, 'right', `out${i}`, 'left')),
      ports: [
        ...[3, 1, 0, 2].map((i) => ({ id: `s-port-${i}`, name: `s${i}`, direction: 'input' as const, endpoint: { id: `s${i}`, side: 'right' } })),
        ...[0, 1, 2, 3].map((i) => ({ id: `out-port-${i}`, name: `out${i}`, direction: 'output' as const, endpoint: { id: `out${i}`, side: 'left' } })),
      ],
    };
    app.addCustomComponent(definition);
    const box = app.selectedComponent!;
    app.components.push(
      { id: 'battery', type: 'battery', x: 0, y: 0, label: 'Battery', on: false, energized: false },
      ...[0, 1, 2, 3].map((i) => ({ id: `switch-${i}`, type: 'switch' as const, x: 20, y: 100 + i * 100, label: `s${i}`, on: false, energized: false })),
      ...[0, 1, 2, 3].map((i) => ({ id: `lamp-${i}`, type: 'lamp' as const, x: 600, y: 100 + i * 100, label: `L${i}`, on: false, energized: false })),
    );
    app.wires = [0, 1, 2, 3].flatMap((i) => [
      wire(`power-${i}`, 'battery', 'right', `switch-${i}`, 'left'),
      wire(`load-${i}`, box.id, `out-port-${i}`, `lamp-${i}`, 'left'),
      wire(`return-${i}`, `lamp-${i}`, 'right', 'battery', 'left'),
    ]);
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), app.getComponent('switch-0')!, 'right');
    app.handleTerminal(new MouseEvent('click'), box, 'group:input:s');
    fixture.detectChanges();
    const choices = fixture.nativeElement.querySelectorAll('[role="dialog"] .custom-editor-item button') as NodeListOf<HTMLButtonElement>;
    expect(Array.from(choices).map((button) => button.textContent?.trim())).toEqual([
      's[0] (s0)', 's[1] (s1)', 's[2] (s2)', 's[3] (s3)',
    ]);
    choices[0].click();
    for (const i of [1, 2, 3]) {
      app.handleTerminal(new MouseEvent('click'), box, 'group:input:s');
      app.handleTerminal(new MouseEvent('click'), app.getComponent(`switch-${i}`)!, 'right');
      app.chooseGroupMember(`s-port-${i}`);
    }
    expect(app.wires).toHaveLength(16);
    expect(app.wires.slice(-4).map((entry) => entry.from.id === box.id ? entry.from.side : entry.to.side))
      .toEqual(['s-port-0', 's-port-1', 's-port-2', 's-port-3']);
    expect(app.pinName(box, 's-port-2')).toBe('s[2] (s2)');
    expect(app.wirePath(app.wires[12])).toContain('M ');
    app.handleTerminal(new MouseEvent('click'), box, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), app.getComponent('switch-0')!, 'right');
    app.chooseGroupMember('s-port-0');
    expect(app.wires).toHaveLength(16);
    expect(app.toastMessage).toContain('already connected');
    app.handleTerminal(new MouseEvent('click'), box, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), app.getComponent('switch-0')!, 'right');
    app.onKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(app.pendingGroupConnection).toBeNull();
    expect(app.wires).toHaveLength(16);
    app.runSimulation();
    app.toggleSwitch(app.getComponent('switch-0')!);
    app.toggleSwitch(app.getComponent('switch-2')!);
    expect([0, 1, 2, 3].map((i) => app.getComponent(`lamp-${i}`)!.energized)).toEqual([true, false, true, false]);
    app.runSimulation();
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.wires).toHaveLength(16);
    restored.componentInstance.runSimulation();
    expect([0, 1, 2, 3].map((i) => restored.componentInstance.getComponent(`lamp-${i}`)!.energized))
      .toEqual([true, false, true, false]);
    restored.destroy();
    fixture.destroy();
  });

  it('retains individual group-member wires in nested custom components and protects their indexes', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const definition = {
      id: 'child-group', name: 'Child',
      components: [0, 1].map((i) => ({
        id: `in-${i}`, type: 'input' as const, x: 0, y: 0, label: `s${i}`,
        on: false, energized: false, groupName: 's', groupIndex: i,
      })),
      wires: [],
      ports: [0, 1].map((i) => ({
        id: `port-${i}`, name: `s${i}`, direction: 'input' as const, endpoint: { id: `in-${i}`, side: 'right' },
      })),
    };
    app.addCustomComponent(definition);
    const child = app.selectedComponent!;
    app.addComponent('switch');
    const switchItem = app.selectedComponent!;
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), switchItem, 'right');
    app.handleTerminal(new MouseEvent('click'), child, 'group:input:s');
    app.chooseGroupMember('port-0');
    app.addComponent('input');
    const marker = app.selectedComponent!;
    app.addComponent('battery');
    const battery = app.selectedComponent!;
    app.wires.push({ id: 'power-marker', from: { id: battery.id, side: 'right' },
      to: { id: marker.id, side: 'left' }, energized: false });
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), marker, 'right');
    app.handleTerminal(new MouseEvent('click'), child, 'group:input:s');
    app.chooseGroupMember('port-1');
    expect(app.hiddenConnection(app.wires[2])).toBe(false);
    expect(app.wirePath(app.wires[2])).toContain('M ');
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, everyComponent(app));
    const parent = app.customLibrary.find((entry) => entry.id !== definition.id)!;
    expect(parent.wires[0].to.side).toBe('port-0');
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.customLibrary.find((entry) => entry.id === parent.id)?.wires[0].to.side).toBe('port-0');
    restored.destroy();
    app.editCustomDefinition(child);
    app.components[0].groupIndex = 2;
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('connected terminal group has changed');
    fixture.destroy();
  });

  it('connects terminal groups by index without shorting their signals and restores them from a project', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const marker = (id: string, type: 'input' | 'output', groupName?: string, groupIndex?: number) => ({
      id, type, x: 0, y: 0, label: id, on: false, energized: false, groupName, groupIndex,
    });
    const wire = (id: string, from: string, fromSide: string, to: string, toSide: string) => ({
      id, from: { id: from, side: fromSide }, to: { id: to, side: toSide }, energized: false,
    });
    const source = {
      id: 'source', name: 'Source',
      components: [
        { id: 'battery', type: 'battery' as const, x: 0, y: 0, label: 'Battery', on: false, energized: false },
        ...[3, 1, 0, 2].map((i) => marker(`s${i}`, 'output', 's', i)),
      ],
      wires: [0, 1, 2, 3].map((i) => wire(`s-wire-${i}`, 'battery', i === 0 ? 'right' : 'left', `s${i}`, 'left')),
      ports: [3, 1, 0, 2].map((i) => ({ id: `s-port-${i}`, name: `s${i}`, direction: 'output' as const, endpoint: { id: `s${i}`, side: 'left' } })),
    };
    const target = {
      id: 'target', name: 'Target',
      components: [
        ...[2, 3, 1, 0].map((i) => marker(`t${i}`, 'input', 't', i)),
        ...[0, 1, 2, 3].map((i) => marker(`o${i}`, 'output')),
      ],
      wires: [0, 1, 2, 3].map((i) => wire(`t-wire-${i}`, `t${i}`, 'right', `o${i}`, 'left')),
      ports: [
        ...[2, 3, 1, 0].map((i) => ({ id: `t-port-${i}`, name: `t${i}`, direction: 'input' as const, endpoint: { id: `t${i}`, side: 'right' } })),
        ...[0, 1, 2, 3].map((i) => ({ id: `o-port-${i}`, name: `o${i}`, direction: 'output' as const, endpoint: { id: `o${i}`, side: 'left' } })),
      ],
    };
    app.addCustomComponent(source);
    const first = app.selectedComponent!;
    app.addCustomComponent(target);
    const second = app.selectedComponent!;
    app.components.push(
      { id: 'lamp-a', type: 'lamp', x: 400, y: 100, label: 'A', on: false, energized: false },
      { id: 'lamp-b', type: 'lamp', x: 400, y: 200, label: 'B', on: false, energized: false },
    );
    app.wires.push(
      wire('a1', second.id, 'o-port-0', 'lamp-a', 'left'),
      wire('a2', second.id, 'o-port-1', 'lamp-a', 'right'),
      wire('b1', second.id, 'o-port-2', 'lamp-b', 'left'),
      wire('b2', second.id, 'o-port-3', 'lamp-b', 'right'),
    );
    expect(app.getPins(first).map((pin) => pin.name)).toEqual(['s [4]']);
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), first, 'group:output:s');
    app.handleTerminal(new MouseEvent('click'), second, 'group:input:t');
    expect(app.wires).toHaveLength(5);
    app.runSimulation();
    expect(app.components.filter((item) => item.type === 'lamp').map((item) => item.energized)).toEqual([true, false]);
    expect(app.wires[4].energized).toBe(true);
    app.runSimulation();
    app.saveProject();
    const restoredTop = TestBed.createComponent(App);
    restoredTop.detectChanges();
    expect(restoredTop.componentInstance.wires).toHaveLength(5);
    restoredTop.componentInstance.runSimulation();
    expect(restoredTop.componentInstance.components.filter((item) => item.type === 'lamp').map((item) => item.energized))
      .toEqual([true, false]);
    restoredTop.destroy();
    const wrapper = {
      id: 'wrapper', name: 'Wrapper',
      components: [
        { ...first, id: 'nested-source', custom: source },
        { ...second, id: 'nested-target', custom: target },
      ],
      wires: [wire('nested-group', 'nested-source', 'group:output:s', 'nested-target', 'group:input:t')],
      ports: [0, 1, 2, 3].map((i) => ({
        id: `out-${i}`, name: `o${i}`, direction: 'output' as const,
        endpoint: { id: 'nested-target', side: `o-port-${i}` },
      })),
    };
    app.components = app.components.filter((item) => item.type === 'lamp');
    app.wires = [];
    app.addCustomComponent(wrapper);
    const box = app.selectedComponent!;
    app.wires = [
      wire('a1', box.id, 'out-0', 'lamp-a', 'left'),
      wire('a2', box.id, 'out-1', 'lamp-a', 'right'),
      wire('b1', box.id, 'out-2', 'lamp-b', 'left'),
      wire('b2', box.id, 'out-3', 'lamp-b', 'right'),
    ];
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.wires).toHaveLength(4);
    expect(restored.componentInstance.components.find((item) => item.type === 'custom')?.custom?.wires[0].from.side)
      .toBe('group:output:s');
    restored.componentInstance.runSimulation();
    expect(restored.componentInstance.components.filter((item) => item.type === 'lamp').map((item) => item.energized))
      .toEqual([true, false]);
    restored.destroy();
    fixture.destroy();
  });

  it('rejects incompatible terminal groups and protects connected groups during definition edits', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const definition = {
      id: 'grouped', name: 'Grouped',
      components: [0, 1].map((i) => ({
        id: `input-${i}`, type: 'input' as const, x: 0, y: 0, label: `s${i}`,
        on: false, energized: false, groupName: 's', groupIndex: i,
      })),
      wires: [],
      ports: [0, 1].map((i) => ({
        id: `port-${i}`, name: `s${i}`, direction: 'input' as const, endpoint: { id: `input-${i}`, side: 'right' },
      })),
    };
    app.addCustomComponent(definition);
    const first = app.selectedComponent!;
    const other = structuredClone(definition);
    other.id = 'other';
    other.components[1].groupIndex = 2;
    app.addCustomComponent(other);
    const second = app.selectedComponent!;
    app.addComponent('lamp');
    const lamp = app.selectedComponent!;
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), first, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), second, 'group:input:s');
    expect(app.wires).toHaveLength(0);
    expect(app.toastMessage).toContain('same indexes');
    app.handleTerminal(new MouseEvent('click'), first, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), lamp, 'left');
    expect(app.wires).toHaveLength(0);
    expect(app.pendingGroupConnection?.members.map((member) => member.label)).toEqual(['s[0] (s0)', 's[1] (s1)']);
    app.cancelGroupConnection();
    app.addCustomComponent(definition);
    const compatible = app.selectedComponent!;
    app.setTool('wire');
    app.handleTerminal(new MouseEvent('click'), first, 'group:input:s');
    app.handleTerminal(new MouseEvent('click'), compatible, 'group:input:s');
    expect(app.wires).toHaveLength(1);
    app.editCustomDefinition(first);
    app.components[1].groupIndex = 3;
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('connected terminal group has changed');
    fixture.destroy();
  });

  it('configures marker groups in properties and rejects duplicate indexes', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [0, 1].map((i) => ({
      id: `in-${i}`, type: 'input' as const, x: i * 100, y: 0, label: `s${i}`, on: false, energized: false,
    }));
    app.selected = { kind: 'component', id: 'in-0' };
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#group-name-in-0') as HTMLInputElement;
    input.value = 's';
    input.dispatchEvent(new Event('input'));
    expect(app.components[0].groupIndex).toBe(0);
    app.components[1].groupName = 's';
    app.components[1].groupIndex = 0;
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, everyComponent(app));
    expect(app.customLibrary).toHaveLength(0);
    expect(app.toastMessage).toContain('unique');
    app.components[1].groupIndex = 1;
    app.saveCustomComponent(app.projectName, everyComponent(app));
    expect(app.customLibrary).toHaveLength(1);
    expect(app.customLibrary[0].components.map((item) => item.groupIndex)).toEqual([0, 1]);
    fixture.destroy();
  });

  it('does not hide individually connected terminals when grouping an existing definition', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const definition = {
      id: 'plain', name: 'Plain',
      components: [0, 1].map((i) => ({
        id: `in-${i}`, type: 'input' as const, x: 0, y: 0, label: `s${i}`, on: false, energized: false,
      })),
      wires: [],
      ports: [0, 1].map((i) => ({
        id: `port-${i}`, name: `s${i}`, direction: 'input' as const, endpoint: { id: `in-${i}`, side: 'right' },
      })),
    };
    app.addCustomComponent(definition);
    const box = app.selectedComponent!;
    app.addComponent('lamp');
    app.wires = [{
      id: 'wire', from: { id: box.id, side: 'port-0' },
      to: { id: app.selectedComponent!.id, side: 'left' }, energized: false,
    }];
    app.editCustomDefinition(box);
    app.components.forEach((item, index) => {
      item.groupName = 's';
      item.groupIndex = index;
    });
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('removed terminal is connected');
    fixture.destroy();
  });

  it('opens nested definitions in tabs and preserves parent drafts while propagating saved changes', () => {
    const child = savedDefinition('child', 'Child');
    const parent = {
      id: 'parent', name: 'Parent',
      components: ['a', 'b'].map((id) => ({
        id, type: 'custom' as const, x: 0, y: 0, label: 'Child',
        on: false, energized: false, custom: structuredClone(child),
      })),
      wires: [],
      ports: [{ id: 'p', name: 'In', direction: 'input' as const, endpoint: { id: 'a', side: 'port-0' } }],
    };
    localStorage.setItem('rele-lab-components', JSON.stringify([child, parent]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addCustomComponent(parent);
    app.addCustomComponent(parent);
    app.editCustomDefinition(app.selectedComponent!);
    const parentTab = app.activeTabId;
    app.addComponent('lamp');
    app.editCustomDefinition(app.components.find((item) => item.id === 'a')!);
    const childTab = app.activeTabId;
    expect(app.circuitTabs.map((tab) => tab.projectName)).toEqual(['New circuit', 'Parent', 'Child']);
    app.addComponent('clock');
    app.switchCircuitTab(parentTab);
    expect(app.components.some((item) => item.type === 'lamp')).toBe(true);
    app.editCustomDefinition(app.components.find((item) => item.id === 'b')!);
    expect(app.activeTabId).toBe(childTab);
    expect(app.circuitTabs).toHaveLength(3);
    expect(app.components.some((item) => item.type === 'clock')).toBe(true);
    app.saveCustomDefinitionEdits();
    expect(app.activeTabId).toBe(parentTab);
    expect(app.components.some((item) => item.type === 'lamp')).toBe(true);
    expect(app.components.filter((item) => item.type === 'custom').map((item) => item.custom?.components.length))
      .toEqual([2, 2]);
    expect(app.customLibrary.find((entry) => entry.id === 'child')?.components).toHaveLength(2);
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components[0].custom?.components[0].custom?.components).toHaveLength(2);
    expect(restored.componentInstance.components[0].custom?.components.some((item) => item.type === 'lamp')).toBe(false);
    restored.destroy();
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).toBeNull();
    expect(app.circuitTabs).toHaveLength(0);
    expect(app.components.map((item) => item.custom?.components.some((part) => part.type === 'lamp'))).toEqual([true, true]);
    fixture.destroy();
  });

  it('blocks removal of terminals used in an open draft and prevents closing a parent with a child tab', () => {
    const child = {
      ...savedDefinition('child', 'Child'),
      components: [
        ...savedDefinition('child', 'Child').components,
        { id: 'out', type: 'output' as const, x: 0, y: 0, label: 'Out', on: false, energized: false },
      ],
      ports: [
        ...savedDefinition('child', 'Child').ports,
        { id: 'port-1', name: 'Out', direction: 'output' as const, endpoint: { id: 'out', side: 'left' } },
      ],
    };
    const parent = {
      id: 'parent', name: 'Parent',
      components: [
        { id: 'nested', type: 'custom' as const, x: 0, y: 0, label: 'Child', on: false, energized: false, custom: child },
        { id: 'input', type: 'input' as const, x: 0, y: 0, label: 'In', on: false, energized: false },
      ],
      wires: [],
      ports: [{ id: 'p', name: 'In', direction: 'input' as const, endpoint: { id: 'input', side: 'right' } }],
    };
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.addCustomComponent(parent);
    app.editCustomDefinition(app.selectedComponent!);
    const parentTab = app.activeTabId;
    app.wires.push({ id: 'draft-wire', from: { id: 'nested', side: 'port-1' },
      to: { id: 'input', side: 'left' }, energized: false });
    app.editCustomDefinition(app.components[0]);
    const childTab = app.activeTabId;
    app.components = app.components.filter((item) => item.id !== 'out');
    app.saveCustomDefinitionEdits();
    expect(app.toastMessage).toContain('removed terminal is connected');
    expect(app.activeTabId).toBe(childTab);
    app.switchCircuitTab(parentTab);
    app.saveCustomDefinitionEdits();
    expect(app.toastMessage).toContain('nested circuit tabs first');
    expect(app.activeTabId).toBe(parentTab);
    expect(app.wires).toHaveLength(1);
    fixture.destroy();
  });

  it('switches tabs without losing drafts and cancels a nested edit independently', () => {
    const child = savedDefinition('child', 'Child');
    const parent = {
      id: 'parent', name: 'Parent',
      components: [{ id: 'nested', type: 'custom' as const, x: 0, y: 0, label: 'Child',
        on: false, energized: false, custom: child }],
      wires: [],
      ports: [{ id: 'p', name: 'In', direction: 'input' as const, endpoint: { id: 'nested', side: 'port-0' } }],
    };
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addCustomComponent(parent);
    app.editCustomDefinition(app.selectedComponent!);
    const parentTab = app.activeTabId;
    app.addComponent('lamp');
    app.editCustomDefinition(app.components.find((item) => item.id === 'nested')!);
    app.addComponent('clock');
    app.switchCircuitTab(0);
    expect(app.components[0].custom?.components).toHaveLength(1);
    const childTab = app.circuitTabs.find((tab) => tab.original?.id === 'child')!;
    app.switchCircuitTab(childTab.id);
    expect(app.components.some((item) => item.type === 'clock')).toBe(true);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    app.cancelCustomDefinitionEdits();
    confirm.mockRestore();
    expect(app.activeTabId).toBe(parentTab);
    expect(app.components.some((item) => item.type === 'lamp')).toBe(true);
    expect(app.components[0].custom?.components).toHaveLength(1);
    fixture.destroy();
  });

  it('edits a shared definition throughout the circuit and library and persists it', () => {
    const counter = savedDefinition('counter', 'Counter');
    const outer = {
      id: 'outer', name: 'Outer',
      components: [{ id: 'nested', type: 'custom' as const, x: 0, y: 0, label: 'Counter',
        on: false, energized: false, custom: structuredClone(counter) }],
      wires: [],
      ports: [{ id: 'outer-port', name: 'In', direction: 'input' as const, endpoint: { id: 'nested', side: 'port-0' } }],
    };
    localStorage.setItem('rele-lab-components', JSON.stringify([counter, outer]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addCustomComponent(counter);
    const first = app.selectedComponent!;
    app.addCustomComponent(counter);
    const second = app.selectedComponent!;
    second.label = 'Counter 2';
    app.addCustomComponent(outer);
    const box = app.selectedComponent!;
    app.wires = [{ id: 'w-100', from: { id: first.id, side: 'port-0' },
      to: { id: second.id, side: 'port-0' }, energized: false }];
    app.selected = { kind: 'component', id: first.id };
    (fixture.nativeElement.querySelector('[aria-label="Select"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(app.selectedComponent?.type).toBe('custom');
    expect(fixture.nativeElement.querySelector('.inspector-body')?.textContent).toContain('Edit definition');
    first.label = 'Left counter';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.selected-title')?.textContent).toBe('Counter');
    expect(fixture.nativeElement.querySelector('.inspector-body')?.textContent).not.toContain('Custom component');
    first.label = 'Counter';
    fixture.detectChanges();
    const editButton = [...fixture.nativeElement.querySelectorAll('button')]
      .find((button) => (button as HTMLButtonElement).textContent?.trim() === 'Edit definition') as HTMLButtonElement;
    editButton.click();
    expect(app.editingCustom).not.toBeNull();
    app.projectName = 'Improved counter';
    app.components[0].label = 'Signal';
    app.addComponent('relay_spdt');
    app.saveCustomDefinitionEdits();

    expect(app.editingCustom).toBeNull();
    expect(app.components.map((item) => item.label)).toEqual(['Improved counter', 'Counter 2', 'Outer']);
    expect(app.components.slice(0, 2).map((item) => item.custom?.components.length)).toEqual([2, 2]);
    expect(app.components[0].custom?.ports[0]).toMatchObject({ id: 'port-0', name: 'Signal' });
    expect(app.wires[0].from).toEqual({ id: first.id, side: 'port-0' });
    expect(app.components.find((item) => item.id === box.id)?.custom?.components[0].custom?.name).toBe('Improved counter');
    expect(app.customLibrary.find((entry) => entry.id === 'outer')?.components[0].custom?.name).toBe('Improved counter');

    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components.slice(0, 2).map((item) => item.custom?.name))
      .toEqual(['Improved counter', 'Improved counter']);
    expect(restored.componentInstance.customLibrary.find((entry) => entry.id === 'counter')?.components).toHaveLength(2);
    expect(restored.componentInstance.wires).toHaveLength(1);
    restored.destroy();
    fixture.destroy();
  });

  it('prevents removing connected terminals, including terminals exposed by a containing definition', () => {
    const counter = {
      ...savedDefinition('counter', 'Counter'),
      components: [
        ...savedDefinition('counter', 'Counter').components,
        { id: 'output', type: 'output' as const, x: 0, y: 0, label: 'Out', on: false, energized: false },
      ],
      ports: [
        ...savedDefinition('counter', 'Counter').ports,
        { id: 'port-1', name: 'Out', direction: 'output' as const, endpoint: { id: 'output', side: 'left' } },
      ],
    };
    const outer = {
      id: 'outer', name: 'Outer',
      components: [{ id: 'nested', type: 'custom' as const, x: 0, y: 0, label: 'Counter',
        on: false, energized: false, custom: counter }],
      wires: [],
      ports: [{ id: 'exposed', name: 'Out', direction: 'output' as const, endpoint: { id: 'nested', side: 'port-1' } }],
    };
    localStorage.setItem('rele-lab-components', JSON.stringify([counter, outer]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addCustomComponent(counter);
    app.editCustomDefinition(app.selectedComponent!);
    app.components = app.components.filter((item) => item.id !== 'output');
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('removed terminal is connected');
    expect(app.customLibrary[0].ports).toHaveLength(2);
    expect(localStorage.getItem('rele-lab-project')).toBeNull();
    fixture.destroy();
  });

  it('does not reuse a removed terminal id for a newly added marker', () => {
    const counter = {
      ...savedDefinition('counter', 'Counter'),
      components: [
        ...savedDefinition('counter', 'Counter').components,
        { id: 'output', type: 'output' as const, x: 0, y: 0, label: 'Out', on: false, energized: false },
      ],
      ports: [
        ...savedDefinition('counter', 'Counter').ports,
        { id: 'port-1', name: 'Out', direction: 'output' as const, endpoint: { id: 'output', side: 'left' } },
      ],
    };
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.addCustomComponent(counter);
    app.editCustomDefinition(app.selectedComponent!);
    app.components = app.components.filter((item) => item.id !== 'output');
    app.addComponent('output');
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).toBeNull();
    expect(app.components[0].custom?.ports.map((port) => port.id)).toEqual(['port-0', 'port-2']);
    fixture.destroy();
  });

  it('preserves legacy terminal endpoints and their connections while editing', () => {
    const definition = savedDefinition('legacy', 'Legacy');
    definition.ports[0].endpoint.side = 'left';
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.addCustomComponent(definition);
    const first = app.selectedComponent!;
    app.addCustomComponent(definition);
    const second = app.selectedComponent!;
    app.wires = [{ id: 'w', from: { id: first.id, side: 'port-0' },
      to: { id: second.id, side: 'port-0' }, energized: false }];
    app.editCustomDefinition(first);
    app.addComponent('lamp');
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).toBeNull();
    expect(app.components[0].custom?.ports).toEqual(definition.ports);
    expect(app.wires).toHaveLength(1);
    fixture.destroy();
  });

  it('simulates all instances using the edited definition', () => {
    vi.useFakeTimers();
    const definition = {
      id: 'clock-box', name: 'Clock box',
      components: [
        { id: 'in', type: 'input' as const, x: 0, y: 0, label: 'In', on: false, energized: false },
        { id: 'clock', type: 'clock' as const, x: 0, y: 0, label: 'Clock', on: false, energized: false, intervalMs: 100 },
        { id: 'out', type: 'output' as const, x: 0, y: 0, label: 'Out', on: false, energized: false },
      ],
      wires: [
        { id: 'a', from: { id: 'in', side: 'right' }, to: { id: 'clock', side: 'left' }, energized: false },
        { id: 'b', from: { id: 'clock', side: 'right' }, to: { id: 'out', side: 'left' }, energized: false },
      ],
      ports: [
        { id: 'in', name: 'In', direction: 'input' as const, endpoint: { id: 'in', side: 'right' } },
        { id: 'out', name: 'Out', direction: 'output' as const, endpoint: { id: 'out', side: 'left' } },
      ],
    };
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.components = [
      { id: 'battery', type: 'battery', x: 0, y: 0, label: 'Battery', on: false, energized: false },
      { id: 'lamp1', type: 'lamp', x: 0, y: 0, label: 'Lamp 1', on: false, energized: false },
      { id: 'lamp2', type: 'lamp', x: 0, y: 0, label: 'Lamp 2', on: false, energized: false },
    ];
    app.addCustomComponent(definition);
    const first = app.selectedComponent!;
    app.addCustomComponent(definition);
    const second = app.selectedComponent!;
    app.wires = [first, second].flatMap((box, index) => [
      { id: `power-${index}`, from: { id: 'battery', side: 'right' }, to: { id: box.id, side: 'in' }, energized: false },
      { id: `output-${index}`, from: { id: box.id, side: 'out' }, to: { id: `lamp${index + 1}`, side: 'left' }, energized: false },
      { id: `return-${index}`, from: { id: `lamp${index + 1}`, side: 'right' }, to: { id: 'battery', side: 'left' }, energized: false },
    ]);
    app.editCustomDefinition(first);
    app.components.find((item) => item.id === 'clock')!.intervalMs = 200;
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom, app.toastMessage).toBeNull();
    expect(app.components.filter((item) => item.type === 'custom').map((item) =>
      item.custom?.components.find((entry) => entry.id === 'clock')?.intervalMs)).toEqual([200, 200]);
    app.runSimulation();
    vi.advanceTimersByTime(199);
    expect(app.components.filter((item) => item.type === 'lamp').map((item) => item.energized)).toEqual([false, false]);
    vi.advanceTimersByTime(1);
    expect(app.components.filter((item) => item.type === 'lamp').map((item) => item.energized)).toEqual([true, true]);
    fixture.destroy();
  });

  it('rejects adding a definition inside itself', () => {
    const counter = savedDefinition('counter', 'Counter');
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.addCustomComponent(counter);
    app.editCustomDefinition(app.selectedComponent!);
    app.addCustomComponent(counter);
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('cannot contain itself');
    expect(localStorage.getItem('rele-lab-project')).toBeNull();
    fixture.destroy();
  });

  it('updates the correct library definition when imported ids conflict', () => {
    const existing = savedDefinition('shared', 'Existing');
    const imported = savedDefinition('shared', 'Imported');
    localStorage.setItem('rele-lab-components', JSON.stringify([existing]));
    localStorage.setItem('rele-lab-project', JSON.stringify({
      version: 1, components: [{ id: 'c-1', type: 'custom', x: 0, y: 0, label: 'Imported', custom: imported }], wires: [],
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    expect(app.customLibrary.map((entry) => entry.name)).toEqual(['Existing', 'Imported']);
    app.editCustomDefinition(app.components[0]);
    app.addComponent('lamp');
    app.saveCustomDefinitionEdits();
    expect(app.customLibrary.map((entry) => entry.components.length)).toEqual([1, 2]);
    expect(app.components[0].custom?.components).toHaveLength(2);
    fixture.destroy();
  });

  it('keeps the original circuit on cancel and on library storage failure', () => {
    const counter = savedDefinition('counter', 'Counter');
    localStorage.setItem('rele-lab-components', JSON.stringify([counter]));
    localStorage.setItem('rele-lab-project', JSON.stringify({ version: 1, name: 'Saved', components: [], wires: [] }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addCustomComponent(counter);
    app.editCustomDefinition(app.selectedComponent!);
    app.addComponent('lamp');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    app.cancelCustomDefinitionEdits();
    expect(app.components).toHaveLength(1);
    expect(app.components[0].custom?.components).toHaveLength(1);
    confirm.mockRestore();
    app.editCustomDefinition(app.components[0]);
    app.addComponent('lamp');
    const originalProject = localStorage.getItem('rele-lab-project');
    const setItem = Storage.prototype.setItem;
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === 'rele-lab-components') throw new Error('Storage unavailable');
      setItem.call(this, key, value);
    });
    app.saveCustomDefinitionEdits();
    expect(app.editingCustom).not.toBeNull();
    expect(app.toastMessage).toContain('changes were not applied');
    expect(localStorage.getItem('rele-lab-project')).toBe(originalProject);
    expect(app.customLibrary[0].components).toHaveLength(1);
    storage.mockRestore();
    fixture.destroy();
  });

  it('stores repeated and nested custom circuits once and restores their references', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    const inner = savedDefinition('inner', 'Inner');
    const outer = {
      id: 'outer',
      name: 'Outer',
      components: ['nested-1', 'nested-2'].map((id) => ({
        id, type: 'custom' as const, x: 0, y: 0, label: 'Inner',
        on: false, energized: false, custom: structuredClone(inner),
      })),
      wires: [],
      ports: [{ id: 'port-0', name: 'In', direction: 'input' as const, endpoint: { id: 'nested-1', side: 'port-0' } }],
    };
    app.addCustomComponent(outer);
    app.addCustomComponent(outer);
    app.wires = [{
      id: 'wire', from: { id: app.components[0].id, side: 'port-0' },
      to: { id: app.components[1].id, side: 'port-0' }, energized: false,
    }];
    app.saveProject();

    const saved = JSON.parse(localStorage.getItem('rele-lab-project')!);
    expect(saved.version).toBe(2);
    expect(saved.definitions).toHaveLength(2);
    expect(saved.components.map((item: { customId: string }) => item.customId)).toEqual(['outer', 'outer']);
    const storedOuter = saved.definitions.find((item: { id: string }) => item.id === 'outer');
    expect(storedOuter.components.map((item: { customId: string }) => item.customId)).toEqual(['inner', 'inner']);
    expect(JSON.stringify(saved).match(/"name":"Inner"/g)).toHaveLength(1);
    expect(saved.components[0].custom).toBeUndefined();

    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components.map((item) => item.custom?.name)).toEqual(['Outer', 'Outer']);
    expect(restored.componentInstance.components[0].custom?.components[0].custom?.name).toBe('Inner');
    expect(restored.componentInstance.wires).toHaveLength(1);
    expect(restored.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Outer', 'Inner']);
    restored.destroy();
    fixture.destroy();
  });

  it('retains different definitions with the same id when saving and loading', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.addCustomComponent(savedDefinition('shared', 'First'));
    app.addCustomComponent(savedDefinition('shared', 'Second'));
    app.saveProject();
    const saved = JSON.parse(localStorage.getItem('rele-lab-project')!);
    expect(saved.definitions).toHaveLength(2);
    expect(new Set(saved.components.map((item: { customId: string }) => item.customId)).size).toBe(2);
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components.map((item) => item.custom?.name)).toEqual(['First', 'Second']);
    restored.destroy();
    fixture.destroy();
  });

  it('rejects missing, duplicate and circular definition references without replacing the circuit', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addComponent('lamp');
    const original = app.components[0];
    const entry = {
      id: 'loop', name: 'Loop',
      components: [{ id: 'child', type: 'custom', x: 0, y: 0, label: 'Child', customId: 'loop' }],
      wires: [], ports: [{ id: 'p', name: 'P', direction: 'input', endpoint: { id: 'child', side: 'p' } }],
    };
    const input = fixture.nativeElement.querySelector('[aria-label="Import circuit"]') as HTMLInputElement;
    const invalidProjects = [
      { version: 2, components: [{ ...original, type: 'custom', customId: 'missing' }], wires: [], definitions: [] },
      { version: 2, components: [], wires: [], definitions: [entry, entry] },
      { version: 2, components: [], wires: [], definitions: [entry] },
    ];
    for (const project of invalidProjects) {
      Object.defineProperty(input, 'files', { configurable: true, value: [{ text: () => Promise.resolve(JSON.stringify(project)) }] });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(app.toastMessage).toBe('The file does not contain a valid project.'));
      expect(app.components).toEqual([original]);
      app.toastMessage = '';
    }
    fixture.destroy();
  });

  it('adds imported components and nested definitions to the library without duplicates', async () => {
    const existing = savedDefinition('existing', 'Existing');
    const inner = savedDefinition('inner', 'Inner');
    const outer = {
      id: 'outer',
      name: 'Outer',
      components: [{ id: 'nested', type: 'custom', x: 0, y: 0, label: 'Inner', on: false, energized: false, custom: inner }],
      wires: [],
      ports: [{ id: 'port-0', name: 'In', direction: 'input', endpoint: { id: 'nested', side: 'port-0' } }],
    };
    const project = {
      version: 1,
      name: 'Imported',
      components: ['c-1', 'c-2'].map((id) => ({ id, type: 'custom', x: 0, y: 0, label: 'Outer', custom: outer })),
      wires: [],
    };
    localStorage.setItem('rele-lab-components', JSON.stringify([existing]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: () => Promise.resolve(JSON.stringify(project)) }] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(app.projectName).toBe('Imported'));
    fixture.detectChanges();
    expect(app.customLibrary.map((entry) => entry.id)).toEqual(['existing', 'outer', 'inner']);
    expect(fixture.nativeElement.querySelector('[aria-label="Add Outer"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Add Inner"]')).not.toBeNull();
    input.dispatchEvent(new Event('change'));
    await Promise.resolve();
    expect(app.customLibrary).toHaveLength(3);

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    app.newProject();
    confirm.mockRestore();
    app.addCustomComponent(app.customLibrary.find((entry) => entry.id === 'outer')!);
    expect(app.selectedComponent?.custom?.id).toBe('outer');
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.customLibrary.map((entry) => entry.id)).toEqual(['existing', 'outer', 'inner']);
    restored.destroy();
    fixture.destroy();
  });

  it('retains both versions of a conflicting definition without duplicating them on reload', () => {
    const existing = savedDefinition('shared', 'Existing version');
    const imported = savedDefinition('shared', 'Imported version');
    localStorage.setItem('rele-lab-components', JSON.stringify([existing]));
    localStorage.setItem('rele-lab-project', JSON.stringify({
      version: 1,
      components: [{ id: 'c-1', type: 'custom', x: 0, y: 0, label: 'Imported version', custom: imported }],
      wires: [],
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    expect(app.customLibrary.map((entry) => entry.name)).toEqual(['Existing version', 'Imported version']);
    expect(app.customLibrary[1].id).not.toBe('shared');
    expect(app.components[0].custom?.id).toBe('shared');
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Existing version', 'Imported version']);
    restored.destroy();
    fixture.destroy();
  });

  it('keeps loaded components available and warns when the library cannot be saved', () => {
    localStorage.setItem('rele-lab-project', JSON.stringify({
      version: 1,
      components: [{ id: 'c-1', type: 'custom', x: 0, y: 0, label: 'Box', custom: savedDefinition('box', 'Box') }],
      wires: [],
    }));
    const store = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Box']);
    expect(fixture.componentInstance.toastMessage).toContain('could not be saved');
    expect(fixture.nativeElement.querySelector('[aria-label="Add Box"]')).not.toBeNull();
    store.mockRestore();
    fixture.destroy();
  });

  it('does not overwrite an unreadable saved library when loading a circuit', () => {
    localStorage.setItem('rele-lab-components', '{invalid');
    localStorage.setItem('rele-lab-project', JSON.stringify({
      version: 1,
      components: [{ id: 'c-1', type: 'custom', x: 0, y: 0, label: 'Box', custom: savedDefinition('box', 'Box') }],
      wires: [],
    }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Box']);
    expect(fixture.componentInstance.toastMessage).toContain('could not be read');
    expect(localStorage.getItem('rele-lab-components')).toBe('{invalid');
    fixture.destroy();
  });

  it('passes current through input and output markers in the original circuit and after reload', () => {
    vi.useFakeTimers();
    const { fixture, app, switchItem, lamp } = timedRelayCircuit();
    const [input] = addMarkers(app, 'r', [{ side: 'A1', direction: 'input', name: 'S1' }], 'input');
    const [output] = addMarkers(app, 'r', [{ side: 'NO', direction: 'output', name: 'F' }], 'output');
    app.wires = app.wires.filter((wire) => wire.id !== 'w2' && wire.id !== 'w5');
    app.wires.push(
      { id: 'outside-in', from: { id: 's', side: 'right' }, to: { id: input, side: 'left' }, energized: false },
      { id: 'outside-out', from: { id: output, side: 'right' }, to: { id: 'l', side: 'left' }, energized: false },
    );
    app.runSimulation();
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(20);
    expect(lamp.energized).toBe(true);
    app.runSimulation();
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components.filter((item) => item.type === 'input' || item.type === 'output')).toHaveLength(2);
    restored.componentInstance.runSimulation();
    vi.advanceTimersByTime(20);
    expect(restored.componentInstance.components.find((item) => item.id === 'l')!.energized).toBe(true);
    restored.destroy();
    fixture.destroy();
  });

  it('requires a selected marker and excludes unchecked markers from the box', () => {
    const { app } = timedRelayCircuit();
    const markers = addMarkers(app, 'r', [
      { side: 'A1', direction: 'input', name: 'S1' },
      { side: 'NO', direction: 'output', name: 'F' },
    ]);
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, new Set(['r']));
    expect(app.customLibrary).toHaveLength(0);
    expect(app.toastMessage).toContain('Input or Output');
    app.saveCustomComponent(app.projectName, new Set(['r', markers[1]]));
    expect(app.customLibrary[0].ports.map((port) => port.name)).toEqual(['F']);
    expect(app.customLibrary[0].wires.map((wire) => wire.id)).toEqual(['wire-marker-1']);
  });

  it('keeps previously saved components with directly exposed terminals usable', () => {
    localStorage.setItem('rele-lab-components', JSON.stringify([{
      id: 'legacy',
      name: 'Old relay',
      components: [{ id: 'r', type: 'relay_spdt', x: 0, y: 0, label: 'R', on: false, energized: false }],
      wires: [],
      ports: [{ id: 'port-0', name: 'Control', direction: 'input', endpoint: { id: 'r', side: 'A1' } }],
    }]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    expect(app.customLibrary).toHaveLength(1);
    app.addCustomComponent(app.customLibrary[0]);
    expect(app.getPins(app.selectedComponent!)[0].name).toBe('Control');
    fixture.destroy();
  });

  it('preserves ALU behavior when its relays are boxed using markers on every boundary connection', () => {
    vi.useFakeTimers();
    localStorage.setItem('rele-lab-project', JSON.stringify(aluExample));
    const originalFixture = TestBed.createComponent(App);
    originalFixture.detectChanges();
    const boxedFixture = TestBed.createComponent(App);
    boxedFixture.detectChanges();
    const original = originalFixture.componentInstance;
    const boxed = boxedFixture.componentInstance;
    const internal = new Set(boxed.components.filter((item) => item.type === 'relay_spdt').map((item) => item.id));
    const originalWires = [...boxed.wires];
    const crossings = originalWires.filter((wire) => internal.has(wire.from.id) !== internal.has(wire.to.id));
    const markerIds: string[] = [];
    const externalEnds = crossings.map((wire, index) => {
      const inside = internal.has(wire.from.id) ? wire.from : wire.to;
      const outside = internal.has(wire.from.id) ? wire.to : wire.from;
      const direction = boxed.getComponent(outside.id)?.type === 'lamp' ? 'output' : 'input';
      markerIds.push(...addMarkers(boxed, inside.id, [{ side: inside.side, direction, name: `boundary-${index}` }], `alu-${index}`));
      return outside;
    });
    boxed.openCustomEditor();
    boxed.saveCustomComponent(boxed.projectName, new Set([...internal, ...markerIds]));
    const definition = boxed.customLibrary[0];
    expect(definition.ports).toHaveLength(crossings.length);
    boxed.components = boxed.components.filter((item) => !internal.has(item.id) && !markerIds.includes(item.id));
    boxed.wires = originalWires.filter((wire) => !internal.has(wire.from.id) && !internal.has(wire.to.id));
    boxed.addCustomComponent(definition);
    const box = boxed.selectedComponent!;
    externalEnds.forEach((endpoint, index) => {
      const port = definition.ports.find((entry) => entry.name === `boundary-${index}`)!;
      boxed.wires.push({ id: `boundary-wire-${index}`, from: endpoint, to: { id: box.id, side: port.id }, energized: false });
    });

    original.runSimulation();
    boxed.runSimulation();
    for (const switchName of ['s1', 'a', 's1']) {
      vi.advanceTimersByTime(200);
      expect(boxed.components.filter((item) => item.type === 'lamp').map((item) => item.energized))
        .toEqual(original.components.filter((item) => item.type === 'lamp').map((item) => item.energized));
      original.toggleSwitch(original.components.find((item) => item.label === switchName)!);
      boxed.toggleSwitch(boxed.components.find((item) => item.label === switchName)!);
    }
    vi.advanceTimersByTime(200);
    expect(boxed.components.filter((item) => item.type === 'lamp').map((item) => item.energized))
      .toEqual(original.components.filter((item) => item.type === 'lamp').map((item) => item.energized));
    originalFixture.destroy();
    boxedFixture.destroy();
  });

  it('creates a reusable component from selected parts and named markers', () => {
    const { fixture, app } = timedRelayCircuit();
    const markers = addMarkers(app, 'r', [
      { side: 'A1', direction: 'input', name: 'Control' },
      { side: 'NO', direction: 'output', name: 'Result' },
    ]);
    fixture.detectChanges();
    app.openCustomEditor();
    app.saveCustomComponent('Relay module', new Set(['r', 'l', ...markers]));
    expect(app.customLibrary[0].components.map((item) => item.id)).toEqual(['r', 'l', ...markers]);
    expect(app.customLibrary[0].wires.map((wire) => wire.id)).toEqual(['w5', 'wire-marker-0', 'wire-marker-1']);
    expect(app.customLibrary[0].ports.map((port) => [port.name, port.direction])).toEqual([
      ['Control', 'input'], ['Result', 'output'],
    ]);

    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.customLibrary[0].name).toBe('Relay module');
    restored.componentInstance.addCustomComponent(restored.componentInstance.customLibrary[0]);
    const box = restored.componentInstance.components[0];
    expect(restored.componentInstance.getPins(box).map((pin) => [pin.name, pin.x])).toEqual([
      ['Control', 0], ['Result', 176],
    ]);
  });

  it('exports a saved grouped circuit as its own file', () => {
    const definition = savedDefinition('sample', 'Sample module');
    localStorage.setItem('rele-lab-components', JSON.stringify([definition]));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const createObjectURL = vi.fn().mockReturnValue('blob:grouped-circuit');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    (fixture.nativeElement.querySelector('[aria-label="Save Sample module as file"]') as HTMLButtonElement).click();

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:grouped-circuit');
    expect(click).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.toastMessage).toBe('Grouped circuit exported.');
    click.mockRestore();
    vi.unstubAllGlobals();
    fixture.destroy();
  });

  it('loads a grouped-circuit file into the workbench and library', async () => {
    const definition = savedDefinition('imported', 'Imported module');
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('[aria-label="Load grouped circuit"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ text: () => Promise.resolve(JSON.stringify(definition)) }],
    });

    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(fixture.componentInstance.components).toHaveLength(1));
    await vi.waitFor(() => expect(
      fixture.nativeElement.querySelector('[aria-label="Add Imported module"]'),
    ).not.toBeNull());

    expect(fixture.componentInstance.components[0].type).toBe('custom');
    expect(fixture.componentInstance.selectedComponent?.custom?.name).toBe('Imported module');
    expect(fixture.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Imported module']);
    const storedLibrary = JSON.parse(localStorage.getItem('rele-lab-components')!);
    expect(storedLibrary.roots).toEqual(['imported']);
    expect(storedLibrary.definitions[0].name).toBe('Imported module');
    fixture.destroy();
  });

  it('exports and imports a grouped circuit with shared nested definitions', async () => {
    const inner = savedDefinition('inner', 'Inner');
    const outer = {
      id: 'outer', name: 'Outer',
      components: ['a', 'b'].map((id) => ({
        id, type: 'custom' as const, x: 0, y: 0, label: 'Inner',
        on: false, energized: false, custom: structuredClone(inner),
      })),
      wires: [],
      ports: [{ id: 'p', name: 'In', direction: 'input' as const, endpoint: { id: 'a', side: 'port-0' } }],
    };
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const createObjectURL = vi.fn().mockReturnValue('blob:grouped');
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fixture.componentInstance.saveCustomComponentFile(outer);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    const saved = JSON.parse(text);
    expect(saved.version).toBe(2);
    expect(saved.root).toBe('outer');
    expect(saved.definitions).toHaveLength(2);
    expect(saved.definitions.find((entry: { id: string }) => entry.id === 'outer').components
      .map((item: { customId: string }) => item.customId)).toEqual(['inner', 'inner']);
    const input = fixture.nativeElement.querySelector('[aria-label="Load grouped circuit"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: () => Promise.resolve(text) }] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(fixture.componentInstance.selectedComponent?.custom?.name).toBe('Outer'));
    expect(fixture.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Outer', 'Inner']);
    const storedLibrary = JSON.parse(localStorage.getItem('rele-lab-components')!);
    expect(storedLibrary.roots).toEqual(['outer', 'inner']);
    expect(storedLibrary.definitions).toHaveLength(2);
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.customLibrary.map((entry) => entry.name)).toEqual(['Outer', 'Inner']);
    restored.destroy();
    click.mockRestore();
    vi.unstubAllGlobals();
    fixture.destroy();
  });

  it('simulates separate instances of a custom relay and restores their connections', () => {
    vi.useFakeTimers();
    const { fixture, app } = timedRelayCircuit();
    const markers = addMarkers(app, 'r', [
      { side: 'COM', direction: 'input', name: 'COM' },
      { side: 'NO', direction: 'output', name: 'NO' },
      { side: 'A1', direction: 'input', name: 'A1' },
      { side: 'A2', direction: 'input', name: 'A2' },
    ]);
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, new Set(['r', ...markers]));
    const definition = app.customLibrary[0];
    const port = (name: string) => definition.ports.find((entry) => entry.name === name)!.id;
    app.components = app.components.filter((item) => item.id === 'b' || item.id === 's' || item.id === 'l');
    const secondSwitch = { ...app.components[1], id: 's2', label: 'S2' };
    const secondLamp = { ...app.components[2], id: 'l2', label: 'L2' };
    app.components.push(secondSwitch, secondLamp);
    app.wires = [];
    app.addCustomComponent(definition);
    const first = app.selectedComponent!;
    app.addCustomComponent(definition);
    const second = app.selectedComponent!;
    for (const [index, box, switchId, lampId] of [[1, first, 's', 'l'], [2, second, 's2', 'l2']] as const) {
      const connect = (n: number, fromId: string, fromSide: string, toId: string, toSide: string) =>
        app.wires.push({ id: `test-${index}-${n}`, from: { id: fromId, side: fromSide }, to: { id: toId, side: toSide }, energized: false });
      connect(1, 'b', 'right', switchId, 'left');
      connect(2, switchId, 'right', box.id, port('A1'));
      connect(3, box.id, port('A2'), 'b', 'left');
      connect(4, 'b', 'right', box.id, port('COM'));
      connect(5, box.id, port('NO'), lampId, 'left');
      connect(6, lampId, 'right', 'b', 'left');
    }
    app.runSimulation();
    app.toggleSwitch(app.components.find((item) => item.id === 's')!);
    vi.advanceTimersByTime(20);
    expect([app.components.find((item) => item.id === 'l')!.energized, secondLamp.energized]).toEqual([true, false]);
    app.toggleSwitch(secondSwitch);
    vi.advanceTimersByTime(20);
    expect(secondLamp.energized).toBe(true);
    app.toggleSwitch(app.components.find((item) => item.id === 's')!);
    vi.advanceTimersByTime(10);
    expect([app.components.find((item) => item.id === 'l')!.energized, secondLamp.energized]).toEqual([false, true]);
    app.runSimulation();
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components.filter((item) => item.type === 'custom')).toHaveLength(2);
    expect(restored.componentInstance.wires).toHaveLength(12);
    restored.componentInstance.runSimulation();
    vi.advanceTimersByTime(20);
    expect(restored.componentInstance.components.filter((item) => item.type === 'lamp').map((item) => item.energized)).toEqual([false, true]);
    restored.destroy();
    fixture.destroy();
  });

  it('runs a clock inside a custom component', () => {
    vi.useFakeTimers();
    const { app, fixture } = timedRelayCircuit();
    app.components.push({ id: 'clock', type: 'clock', x: 0, y: 0, label: 'Clock', on: false, energized: false, intervalMs: 100 });
    const markers = addMarkers(app, 'clock', [
      { side: 'left', direction: 'input', name: 'Clock in' },
      { side: 'right', direction: 'output', name: 'Clock out' },
    ]);
    app.openCustomEditor();
    app.saveCustomComponent(app.projectName, new Set(['clock', ...markers]));
    const definition = app.customLibrary[0];
    app.components = app.components.filter((item) => item.id === 'b' || item.id === 'l');
    app.wires = [];
    app.addCustomComponent(definition);
    const left = definition.ports.find((entry) => entry.name === 'Clock in')!.id;
    const right = definition.ports.find((entry) => entry.name === 'Clock out')!.id;
    const inner = app.selectedComponent!;
    const outerMarkers = addMarkers(app, inner.id, [
      { side: left, direction: 'input', name: 'Nested in' },
      { side: right, direction: 'output', name: 'Nested out' },
    ], 'outer');
    app.openCustomEditor();
    app.saveCustomComponent('Nested clock', new Set([inner.id, ...outerMarkers]));
    const outer = app.customLibrary[1];
    app.deleteSelection();
    app.addCustomComponent(outer);
    const box = app.selectedComponent!;
    const outerLeft = outer.ports.find((entry) => entry.name === 'Nested in')!.id;
    const outerRight = outer.ports.find((entry) => entry.name === 'Nested out')!.id;
    app.wires = [
      { id: '1', from: { id: 'b', side: 'right' }, to: { id: box.id, side: outerLeft }, energized: false },
      { id: '2', from: { id: box.id, side: outerRight }, to: { id: 'l', side: 'left' }, energized: false },
      { id: '3', from: { id: 'l', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
    ];
    const lamp = app.components.find((item) => item.id === 'l')!;
    app.runSimulation();
    expect(lamp.energized).toBe(false);
    vi.advanceTimersByTime(100);
    expect(lamp.energized).toBe(true);
    vi.advanceTimersByTime(100);
    expect(lamp.energized).toBe(false);
    app.runSimulation();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.customLibrary).toHaveLength(2);
    restored.destroy();
    fixture.destroy();
  });

  it('delays SPDT contact and lamp transitions and cancels short coil pulses', () => {
    vi.useFakeTimers();
    const { app, switchItem, relay, lamp } = timedRelayCircuit();
    app.runSimulation();
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(19);
    expect([relay.energized, lamp.energized]).toEqual([false, false]);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(30);
    expect([relay.energized, lamp.energized]).toEqual([false, false]);

    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(20);
    expect([relay.energized, lamp.energized]).toEqual([true, true]);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(9);
    expect([relay.energized, lamp.energized]).toEqual([true, true]);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(20);
    expect([relay.energized, lamp.energized]).toEqual([true, true]);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(10);
    expect([relay.energized, lamp.energized]).toEqual([false, false]);
  });

  it('applies delays separately to relays connected in cascade', () => {
    vi.useFakeTimers();
    const { app, switchItem, relay } = timedRelayCircuit();
    const second = { id: 'r2', type: 'relay_spdt' as const, x: 0, y: 0, label: 'R2', on: false, energized: false };
    app.components.push(second);
    app.wires.push(
      { id: 'w7', from: { id: 'r', side: 'NO' }, to: { id: 'r2', side: 'A1' }, energized: false },
      { id: 'w8', from: { id: 'r2', side: 'A2' }, to: { id: 'b', side: 'left' }, energized: false },
    );
    app.runSimulation();
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(20);
    expect([relay.energized, second.energized]).toEqual([true, false]);
    vi.advanceTimersByTime(20);
    expect(second.energized).toBe(true);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(10);
    expect([relay.energized, second.energized]).toEqual([false, true]);
    vi.advanceTimersByTime(10);
    expect(second.energized).toBe(false);
  });

  it('catches up relays in cascade in simulated time when the page is late, drawing once', () => {
    vi.useFakeTimers();
    const { app, switchItem, relay } = timedRelayCircuit();
    const second = { id: 'r2', type: 'relay_spdt' as const, x: 0, y: 0, label: 'R2', on: false, energized: false };
    app.components.push(second);
    app.wires.push(
      { id: 'w7', from: { id: 'r', side: 'NO' }, to: { id: 'r2', side: 'A1' }, energized: false },
      { id: 'w8', from: { id: 'r2', side: 'A2' }, to: { id: 'b', side: 'left' }, energized: false },
    );
    let now = performance.now();
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const draw = vi.spyOn((app as unknown as { changeDetector: { markForCheck(): void } }).changeDetector, 'markForCheck');
    app.runSimulation();
    app.toggleSwitch(switchItem);
    // a long redraw: the first relay's timer only runs 100 ms later
    now += 100;
    draw.mockClear();
    vi.advanceTimersByTime(20);
    // R switched at 20 ms and R2, which R powers, at 40 ms: both already happened
    expect([relay.energized, second.energized]).toEqual([true, true]);
    expect(draw).toHaveBeenCalledTimes(1);
    // the release is timed from the instant simulated last, not from when the page caught up
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(10);
    expect([relay.energized, second.energized]).toEqual([false, true]);
    vi.advanceTimersByTime(10);
    expect(second.energized).toBe(false);
    clock.mockRestore();
  });

  it('applies simultaneous transitions before reevaluating contacts', () => {
    vi.useFakeTimers();
    const { app, switchItem, relay } = timedRelayCircuit();
    const second = { id: 'r2', type: 'relay_spdt' as const, x: 0, y: 0, label: 'R2', on: false, energized: false };
    app.components.push(second);
    app.wires = app.wires.filter((wire) => wire.id !== 'w4' && wire.id !== 'w5' && wire.id !== 'w6');
    app.wires.push(
      { id: 'w7', from: { id: 's', side: 'right' }, to: { id: 'r', side: 'COM' }, energized: false },
      { id: 'w8', from: { id: 'r', side: 'NC' }, to: { id: 'r2', side: 'A1' }, energized: false },
      { id: 'w9', from: { id: 'r2', side: 'A2' }, to: { id: 'b', side: 'left' }, energized: false },
    );
    app.runSimulation();
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(20);
    expect([relay.energized, second.energized]).toEqual([true, true]);
    vi.advanceTimersByTime(10);
    expect(second.energized).toBe(false);
  });

  it('multiplies both delays by the selected value', () => {
    vi.useFakeTimers();
    const { fixture, app, switchItem, relay } = timedRelayCircuit();
    fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('select[aria-label="Relay timing multiplier"]') as HTMLSelectElement;
    for (const multiplier of [1, 10, 100, 1000]) {
      select.value = String(multiplier);
      select.dispatchEvent(new Event('change'));
      app.runSimulation();
      app.toggleSwitch(switchItem);
      vi.advanceTimersByTime(20 * multiplier - 1);
      expect(relay.energized).toBe(false);
      vi.advanceTimersByTime(1);
      expect(relay.energized).toBe(true);
      app.toggleSwitch(switchItem);
      vi.advanceTimersByTime(10 * multiplier - 1);
      expect(relay.energized).toBe(true);
      vi.advanceTimersByTime(1);
      expect(relay.energized).toBe(false);
      app.runSimulation();
    }
  });

  it('rescales a pending transition when the multiplier changes and persists the selection', () => {
    vi.useFakeTimers();
    const { fixture, app, switchItem, relay } = timedRelayCircuit();
    fixture.detectChanges();
    app.runSimulation();
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(10);
    const select = fixture.nativeElement.querySelector('select[aria-label="Relay timing multiplier"]') as HTMLSelectElement;
    select.value = '10';
    select.dispatchEvent(new Event('change'));
    vi.advanceTimersByTime(99);
    expect(relay.energized).toBe(false);
    vi.advanceTimersByTime(1);
    expect(relay.energized).toBe(true);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(99);
    expect(relay.energized).toBe(true);
    vi.advanceTimersByTime(1);
    expect(relay.energized).toBe(false);
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.relayDelayMultiplier).toBe(10);
  });

  it('cancels pending transitions when simulation stops, the circuit changes, or the editor is destroyed', async () => {
    vi.useFakeTimers();
    const { fixture, app, switchItem, relay } = timedRelayCircuit();
    app.runSimulation();
    app.toggleSwitch(switchItem);
    app.runSimulation();
    vi.advanceTimersByTime(100);
    expect(relay.energized).toBe(false);
    app.runSimulation();
    await app.fetchExample('full-adder.json');
    vi.advanceTimersByTime(100);
    expect(app.components.every((item) => !item.energized)).toBe(true);
    app.runSimulation();
    app.toggleSwitch(app.components.find((item) => item.label === 'b')!);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets an activated relay return after its battery is removed', () => {
    vi.useFakeTimers();
    const { app, switchItem, relay, lamp } = timedRelayCircuit();
    app.runSimulation();
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(20);
    app.selected = { kind: 'component', id: 'b' };
    app.deleteSelection();
    expect([relay.energized, lamp.energized]).toEqual([true, false]);
    vi.advanceTimersByTime(9);
    expect(relay.energized).toBe(true);
    vi.advanceTimersByTime(1);
    expect(relay.energized).toBe(false);
  });

  it('creates the editor with the SPDT relay in the component library', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Relay SPDT');
    expect(fixture.nativeElement.querySelector('[aria-label="Add Input"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Add Output"]')).not.toBeNull();
  });

  it('toggles the clock output at its configured interval and stops with the simulation', () => {
    vi.useFakeTimers();
    const app = TestBed.createComponent(App).componentInstance;
    const clock = { id: 'clock', type: 'clock' as const, x: 0, y: 0, label: 'Clock', on: false, energized: false, intervalMs: 1000 };
    app.components = [clock];

    app.runSimulation();
    vi.advanceTimersByTime(999);
    expect(clock.on).toBe(false);
    vi.advanceTimersByTime(1);
    expect(clock.on).toBe(true);
    app.runSimulation();
    expect(clock.on).toBe(false);
  });

  it('handles normally open and normally closed push buttons while pressed', () => {
    const app = TestBed.createComponent(App).componentInstance;
    const no = { id: 'no', type: 'push_button_no' as const, x: 0, y: 0, label: 'NA', on: false, energized: false };
    const nc = { id: 'nc', type: 'push_button_nc' as const, x: 0, y: 0, label: 'NF', on: false, energized: false };
    app.components = [no, nc];
    app.running = true;
    const event = new PointerEvent('pointerdown');

    app.pressPushButton(event, no);
    app.pressPushButton(event, nc);
    expect(no.on).toBe(true);
    expect(nc.on).toBe(true);

    app.releasePushButton(no);
    app.releasePushButton(nc);
    expect(no.on).toBe(false);
    expect(nc.on).toBe(false);
  });

  it('loads the SPLIT/MUX network with three inputs and the sum/cout outputs', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    const inputs = app.components.filter((item) => item.type === 'switch').map((item) => item.label);
    const relays = app.components.filter((item) => item.type === 'relay_spdt').map((item) => item.label);
    const outputs = app.components.filter((item) => item.type === 'lamp').map((item) => item.label);

    expect(inputs).toEqual(['a', 'b', 'c']);
    expect(relays).toEqual(['R1', 'R2', 'R3', 'R4', 'R5']);
    expect(outputs).toEqual(['sum', 'cout']);
  });

  it('loads the relay-and-lamp example, and the switch lights the lamp through the relay', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    await app.fetchExample('relay-lamp.json');
    expect(app.toastMessage).not.toContain('could not');
    expect(app.components.map((item) => item.type)).toEqual(['battery', 'switch', 'relay_spdt', 'lamp']);
    vi.useFakeTimers();
    const lamp = app.components.find((item) => item.type === 'lamp')!;
    app.runSimulation();
    expect(lamp.energized).toBe(false);
    app.toggleSwitch(app.components.find((item) => item.type === 'switch')!);
    vi.advanceTimersByTime(20);
    expect(lamp.energized).toBe(true);
  });

  describe('File > From truth table', () => {
    afterEach(() => vi.useRealTimers());

    // The exact search takes a few seconds, more while other spec files run in parallel.
    it('replaces the circuit with the minimal relay circuit and it simulates the table', () => {
      vi.useFakeTimers();
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const app = fixture.componentInstance;
      app.truthTableOpen = true;
      (app as unknown as { changeDetector: { markForCheck(): void } }).changeDetector.markForCheck();
      fixture.detectChanges();
      const dialog = fixture.debugElement.query(By.directive(TruthTableDialog)).componentInstance as TruthTableDialog;
      dialog.generate();
      expect(dialog.busy).toBe(true);
      vi.advanceTimersByTime(50);
      expect([app.truthTableOpen, dialog.busy, dialog.error]).toEqual([false, false, '']);
      expect(app.components.filter((item) => item.type === 'relay_spdt').length).toBe(5);
      expect(app.toastMessage).toContain('5 relays, the proven minimum');
      app.runSimulation();
      const byLabel = (label: string) => app.components.find((item) => item.label === label)!;
      app.toggleSwitch(byLabel('a'));
      app.toggleSwitch(byLabel('b'));
      vi.advanceTimersByTime(1000);
      expect([byLabel('cout').energized, byLabel('sum').energized]).toEqual([true, false]);
      app.runSimulation();
      fixture.destroy();
    }, 20_000);

    it('keeps the dialog and the current circuit when the table is invalid', () => {
      vi.useFakeTimers();
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const app = fixture.componentInstance;
      const before = app.components.length;
      app.truthTableOpen = true;
      app.truthTableText = 'a,b\n0,1';
      (app as unknown as { changeDetector: { markForCheck(): void } }).changeDetector.markForCheck();
      fixture.detectChanges();
      const dialog = fixture.debugElement.query(By.directive(TruthTableDialog)).componentInstance as TruthTableDialog;
      dialog.generate();
      vi.advanceTimersByTime(50);
      expect(app.truthTableOpen).toBe(true);
      expect(dialog.error).toContain('"|" column');
      expect(app.components.length).toBe(before);
      fixture.destroy();
    });
  });

  describe('?example= in the URL', () => {
    const original = location.href;
    afterEach(() => history.replaceState(null, '', original));

    it('loads the named example on start', async () => {
      history.replaceState(null, '', '/editor/?example=latch-memory');
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.componentInstance.projectName).toBe('Latch memory');
      fixture.destroy();
    });

    it('keeps the restored project and shows a toast for an unknown name', async () => {
      localStorage.setItem('rele-lab-project', JSON.stringify((await import('../../public/relay-lamp.json')).default));
      history.replaceState(null, '', '/editor/?example=nope');
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      const app = fixture.componentInstance;
      expect(app.projectName).toBe('Relay and lamp');
      expect(app.toastMessage).toContain('could not be loaded');
      expect(JSON.parse(localStorage.getItem('rele-lab-project')!).name).toBe('Relay and lamp');
      fixture.destroy();
    });

    it('opens a #circuit= link from npm run optimize, arranges it and drops the fragment', async () => {
      const project = (await import('../../public/relay-lamp.json')).default;
      const json = JSON.stringify({ ...project, name: 'Relé ⚡', components: project.components.map((item) => ({ ...item, x: 0, y: 0 })) });
      const base64url = btoa(String.fromCharCode(...new TextEncoder().encode(json)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      history.replaceState(null, '', `/editor/#circuit=${base64url}`);
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const app = fixture.componentInstance;
      expect(app.projectName).toBe('Relé ⚡');
      expect(app.components.length).toBe(project.components.length);
      expect(new Set(app.components.map((item) => `${item.x},${item.y}`)).size).toBe(project.components.length);
      expect(location.hash).toBe('');
      fixture.destroy();
    });

    it('keeps the restored project and shows a toast for a broken #circuit= link', () => {
      localStorage.setItem('rele-lab-project', JSON.stringify({ version: 1, name: 'Mine', components: [], wires: [] }));
      history.replaceState(null, '', '/editor/#circuit=bm90LWpzb24');
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const app = fixture.componentInstance;
      expect(app.projectName).toBe('Mine');
      expect(app.toastMessage).toContain('could not be read');
      fixture.destroy();
    });
  });

  it('loads the MUX/SPLIT logic example with its five outputs', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    await app.fetchExample('logic-gates.json');

    expect(app.projectName).toBe('Logic gates');
    expect(app.components.filter((item) => item.type === 'switch').map((item) => item.label)).toEqual(['a', 'b']);
    expect(app.components.filter((item) => item.type === 'relay_spdt').map((item) => item.label))
      .toEqual(['R1', 'R2', 'R3', 'R4']);
    expect(app.components.filter((item) => item.type === 'lamp').map((item) => item.label))
      .toEqual(['and', 'or', 'nor', 'xor', 'nand']);

    const component = (label: string) => app.components.find((item) => item.label === label);
    const wire = (from: string, fromSide: string, to: string, toSide: string) =>
      app.wires.some((item) =>
        (item.from.id === component(from)?.id && item.from.side === fromSide && item.to.id === component(to)?.id && item.to.side === toSide) ||
        (item.to.id === component(from)?.id && item.to.side === fromSide && item.from.id === component(to)?.id && item.from.side === toSide));

    expect(wire('R1', 'NO', 'b', 'right')).toBe(true);
    expect(wire('R1', 'NC', '5 V', 'left')).toBe(true);
    expect(wire('R1', 'COM', 'and', 'left')).toBe(true);
    expect(wire('R2', 'NO', '5 V', 'right')).toBe(true);
    expect(wire('R2', 'NC', 'b', 'right')).toBe(true);
    expect(wire('R2', 'COM', 'or', 'left')).toBe(true);
    expect(wire('R3', 'NO', '5 V', 'left')).toBe(true);
    expect(wire('R3', 'NC', '5 V', 'right')).toBe(true);
    expect(wire('R4', 'COM', 'R3', 'COM')).toBe(true);
    expect(wire('R4', 'NC', 'nor', 'left')).toBe(true);
    expect(wire('R4', 'NO', 'xor', 'left')).toBe(true);
  });

  it('exposes the circuit examples in the examples menu', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const examplesButton = fixture.nativeElement.querySelector('[aria-haspopup="menu"]') as HTMLButtonElement;
    examplesButton.click();
    fixture.detectChanges();
    const entries = [...fixture.nativeElement.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim());
    expect(entries).toEqual(['Logic gates', 'Full adder', 'ALU 74181', 'Latch memory', 'Counter', 'CPU Fibonacci']);
  });

  it('loads the CPU Fibonacci example with its byte memory, program counter, control unit and display', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('cpu-fibonacci.json');
    const labels = app.components.map((item) => item.label);
    expect(labels).toEqual(expect.arrayContaining(['program counter', 'control unit', 'display C', 'D', 'D bus control', 'C = 0']));
    for (const inside of ['PC', 'PC+1', 'PC incrementer', 'IR', 'memory -> IR', 'dobledabble c', '7-segment-decoder-lib']) expect(labels).not.toContain(inside);
    // the PC and its incrementer
    const counter = app.components.find((item) => item.label === 'program counter');
    expect(counter?.custom?.components.filter((item) => item.type === 'custom').map((item) => item.label).sort()).toEqual(['PC', 'PC incrementer']);
    expect(app.getPins(counter!).map((pin) => pin.name)).toEqual(['v-', 'v+', 'PC [5]', 'reset PC', 'a [5]', 'inc [5]']);
    // the hand-drawn display of C
    const display = app.components.find((item) => item.label === 'display C');
    expect(display?.custom?.components.filter((item) => item.type === 'custom')).toHaveLength(5);
    expect(app.getPins(display!).map((pin) => pin.name)).toEqual(['v-', 'v+', 'C [8]', 'hundreds [7]', 'tens [7]', 'units [7]']);
    // its three digits are on the circuit, fed from its outputs
    const digits = app.components.filter((item) => item.custom?.sevenSegment);
    expect(digits).toHaveLength(3);
    for (const [k, output] of ['hundreds', 'tens', 'units'].entries()) {
      expect(app.wires.some((wire) => [wire.from, wire.to].some((end) => end.id === display!.id && end.side === `group:output:${output}`)
        && [wire.from, wire.to].some((end) => end.id === digits.sort((a, b) => a.x - b.x)[k].id))).toBe(true);
    }
    expect(labels).not.toContain('m');
    // the byte switches and the muxes are inside the memory component
    const component = app.components.find((item) => item.label === 'memory 32 bytes');
    const inside = component?.custom?.components ?? [];
    const memory = inside.filter((item) => item.type === 'switch' && /^\[\d+\] b[0-7]$/.test(item.label));
    expect(memory).toHaveLength(256);
    expect(inside.map((item) => item.label)).toEqual(expect.arrayContaining(['mux b0', 'mux b7']));
    expect(app.getPins(component!).map((pin) => pin.name)).toEqual(
      ['v-', 'v+', 'a [5]', 'd [8]']);
    // the steps, the HALT relay, the IR, PC+1, the decoder, the ALU function, the flag registers and the microcode are inside
    // the control unit
    const unit = app.components.find((item) => item.label === 'control unit');
    const parts = unit?.custom?.components ?? [];
    expect(parts.map((item) => item.label)).toEqual(expect.arrayContaining(['steps lib', 'HALT', 'clock gate', 'IR', 'memory -> IR', 'PC+1', 'instruction decoder',
      'ALU function', 'carry', 'carry out', 'zero', 'microcode']));
    expect(parts.filter((item) => item.type === 'custom').map((item) => item.label)).not.toContain('C = 0');
    // the zero detector stays next to register C: the control unit gets only its one bit
    const detector = app.components.find((item) => item.label === 'C = 0');
    expect(app.getPins(detector!).map((pin) => pin.name)).toEqual(['v-', 'v+', 'd [8]', 'zero']);
    expect(app.getPins(unit!).map((pin) => pin.name)).toEqual(['v-', 'v+', 'clock', 'memory [8]', 'inc [5]',
      'C = 0', 'alu carry out', 'PC [5]', 'reset PC', 'memory -> bus', 'reset [4]', 'bus [4]', 'a -> alu', 'b -> alu',
      'alu -> bus', 's [4]', 'm', 'carry in', 't [11]']);
    expect(app.components.filter((item) => item.type !== 'custom').map((item) => item.type).sort()).toEqual(['battery', 'clock']);
    // no loose lamps: the values are on the displays
    expect(app.components.filter((item) => item.type === 'lamp')).toEqual([]);
    // the microcode gates live inside the "microcode" component
    const microcode = parts.find((item) => item.label === 'microcode');
    const gates = (microcode?.custom?.components ?? []).filter((item) => item.type === 'custom');
    expect(gates.map((item) => item.label)).toEqual(expect.arrayContaining(['t1: reset IR', 't2: PC+1.0 <- inc']));
    expect(labels.some((label) => /^t\d+:/.test(label))).toBe(false);
    // the program in the switches is the user's to change (npm run asm)
    expect(memory.some((item) => item.on)).toBe(true);
  });

  it('organizes the example into input, circuit and output columns without changing connections', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    fixture.detectChanges();
    const originalWires = JSON.stringify(app.wires);
    (fixture.nativeElement.querySelector('.organize-button') as HTMLButtonElement).click();

    const centerX = (item: typeof app.components[number]) => item.x + (item.type === 'relay_spdt' ? 88 : 68);
    const inputs = app.components.filter((item) => item.type === 'switch');
    const outputs = app.components.filter((item) => item.type === 'lamp');
    const middle = app.components.filter((item) => item.type === 'relay_spdt');
    expect(Math.max(...inputs.map(centerX))).toBeLessThan(Math.min(...middle.map(centerX)));
    expect(Math.max(...middle.map(centerX))).toBeLessThan(Math.min(...outputs.map(centerX)));
    expect(Math.max(...outputs.map(centerX))).toBeLessThan(900);
    expect(JSON.stringify(app.wires)).toBe(originalWires);

    const rectangles = app.components.map((item) => {
      const width = item.type === 'relay_spdt' ? 176 : 136;
      const height = item.type === 'relay_spdt' ? 148 : 94;
      const rotated = (item.rotation ?? 0) % 180 !== 0;
      const visualWidth = (rotated ? height : width) / 2;
      const visualHeight = (rotated ? width : height) / 2;
      const x = item.x + width / 2;
      const y = item.y + height / 2;
      return { left: x - visualWidth / 2, right: x + visualWidth / 2,
        top: y - visualHeight / 2, bottom: y + visualHeight / 2 };
    });
    rectangles.forEach((rect, index) => {
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(1400);
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.bottom).toBeLessThanOrEqual(850);
      rectangles.slice(index + 1).forEach((other) => {
        expect(rect.left < other.right && rect.right > other.left &&
          rect.top < other.bottom && rect.bottom > other.top).toBe(false);
      });
    });

    const layout = app.components.map((item) => [item.id, item.x, item.y, item.rotation]);
    app.arrangeComponents();
    expect(app.components.map((item) => [item.id, item.x, item.y, item.rotation])).toEqual(layout);
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.components.map((item) => [item.id, item.x, item.y, item.rotation])).toEqual(layout);
    expect(JSON.stringify(restored.componentInstance.wires)).toBe(originalWires);
  });

  it('orients example relays according to the inferred signal flow', async () => {
    const app = TestBed.createComponent(App).componentInstance;
    await app.fetchExample('full-adder.json');
    const wires = JSON.stringify(app.wires);
    app.arrangeComponents();

    expect(Object.fromEntries(app.components.filter((item) => item.type === 'relay_spdt')
      .map((item) => [item.label, item.rotation]))).toEqual({ R1: 0, R2: 180, R3: 0, R4: 180, R5: 180 });
    expect(JSON.stringify(app.wires)).toBe(wires);
  });

  it('infers split and mux orientations independently of wire creation order', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's1', type: 'switch', x: 100, y: 100, label: 'S1', on: false, energized: false },
      { id: 's2', type: 'switch', x: 100, y: 500, label: 'S2', on: false, energized: false },
      { id: 'r1', type: 'relay_spdt', x: 500, y: 100, label: 'R1', on: false, energized: false, rotation: 180 },
      { id: 'r2', type: 'relay_spdt', x: 500, y: 500, label: 'R2', on: false, energized: false, rotation: 0 },
      { id: 'l1', type: 'lamp', x: 900, y: 100, label: 'L1', on: false, energized: false },
      { id: 'l2', type: 'lamp', x: 900, y: 500, label: 'L2', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w1', from: { id: 'r1', side: 'COM' }, to: { id: 's1', side: 'right' }, energized: false },
      { id: 'w2', from: { id: 'l1', side: 'left' }, to: { id: 'r1', side: 'NC' }, energized: false },
      { id: 'w3', from: { id: 'r2', side: 'NO' }, to: { id: 's2', side: 'right' }, energized: false },
      { id: 'w4', from: { id: 'l2', side: 'left' }, to: { id: 'r2', side: 'COM' }, energized: false },
    ];
    app.arrangeComponents();
    expect(app.components.find((item) => item.id === 'r1')?.rotation).toBe(0);
    expect(app.components.find((item) => item.id === 'r2')?.rotation).toBe(180);
  });

  it('does not infer contact direction from coil-only connections', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 'b', type: 'battery', x: 100, y: 100, label: 'B', on: false, energized: false },
      { id: 'r', type: 'relay_spdt', x: 500, y: 200, label: 'R', on: false, energized: false, rotation: 270 },
    ];
    app.wires = [
      { id: 'w1', from: { id: 'b', side: 'right' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'w2', from: { id: 'b', side: 'left' }, to: { id: 'r', side: 'A2' }, energized: false },
    ];
    app.arrangeComponents();
    expect(app.components[1].rotation).toBe(270);
  });

  it('rotates connected terminals toward each other without changing their connections', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 100, y: 100, label: 'S', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 1000, y: 100, label: 'L', on: false, energized: false },
      { id: 'b', type: 'battery', x: 100, y: 300, label: 'B', on: false, energized: false, rotation: 90 },
    ];
    app.wires = [
      { id: 'w', from: { id: 's', side: 'right' }, to: { id: 'l', side: 'right' }, energized: false },
    ];
    const wires = JSON.stringify(app.wires);
    app.arrangeComponents();

    expect(app.components[0].rotation ?? 0).toBe(0);
    expect(app.components[1].rotation).toBe(180);
    expect(app.components[2].rotation).toBe(90);
    expect(JSON.stringify(app.wires)).toBe(wires);
  });

  it('rotates vertically connected components by a quarter turn', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's1', type: 'switch', x: 100, y: 100, label: 'S1', on: false, energized: false },
      { id: 's2', type: 'switch', x: 100, y: 600, label: 'S2', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w', from: { id: 's1', side: 'right' }, to: { id: 's2', side: 'left' }, energized: false },
    ];
    app.arrangeComponents();

    const expected = app.components[0].y < app.components[1].y ? 90 : 270;
    expect(app.components.map((item) => item.rotation)).toEqual([expected, expected]);
  });

  it('orders connected components to avoid an avoidable crossing', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's1', type: 'switch', x: 100, y: 100, label: 'S1', on: false, energized: false },
      { id: 's2', type: 'switch', x: 100, y: 600, label: 'S2', on: false, energized: false },
      { id: 'r1', type: 'relay_spdt', x: 600, y: 600, label: 'R1', on: false, energized: false },
      { id: 'r2', type: 'relay_spdt', x: 600, y: 100, label: 'R2', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w1', from: { id: 's1', side: 'right' }, to: { id: 'r1', side: 'COM' }, energized: false },
      { id: 'w2', from: { id: 's2', side: 'right' }, to: { id: 'r2', side: 'COM' }, energized: false },
    ];
    app.arrangeComponents();

    expect((app.components[0].y - app.components[1].y) * (app.components[2].y - app.components[3].y)).toBeGreaterThan(0);
  });

  it('spreads large input and output groups across columns without overlapping rotated relays', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      ...Array.from({ length: 12 }, (_, i) =>
        ({ id: `s${i}`, type: 'switch' as const, x: 100, y: i * 10, label: `S${i}`, on: false, energized: false })),
      ...Array.from({ length: 15 }, (_, i) =>
        ({ id: `r${i}`, type: 'relay_spdt' as const, x: 500, y: i * 10, label: `R${i}`, on: false, energized: false, rotation: 90 })),
      ...Array.from({ length: 11 }, (_, i) =>
        ({ id: `l${i}`, type: 'lamp' as const, x: 1000, y: i * 10, label: `L${i}`, on: false, energized: false })),
    ];
    app.arrangeComponents();
    const inputs = app.components.filter((item) => item.type === 'switch');
    const relays = app.components.filter((item) => item.type === 'relay_spdt');
    const outputs = app.components.filter((item) => item.type === 'lamp');

    expect(new Set(inputs.map((item) => item.x)).size).toBeGreaterThan(1);
    expect(new Set(outputs.map((item) => item.x)).size).toBeGreaterThan(1);
    expect(Math.max(...inputs.map((item) => item.x + 68))).toBeLessThan(Math.min(...relays.map((item) => item.x + 88)));
    expect(Math.max(...relays.map((item) => item.x + 88))).toBeLessThan(Math.min(...outputs.map((item) => item.x + 68)));
    for (const [index, item] of app.components.entries()) {
      const bounds = (component: typeof item) => {
        const width = component.type === 'relay_spdt' ? 176 : 136;
        const height = component.type === 'relay_spdt' ? 148 : 94;
        const rotated = (component.rotation ?? 0) % 180 !== 0;
        return { x: component.x + width / 2, y: component.y + height / 2,
          width: (rotated ? height : width) / 2, height: (rotated ? width : height) / 2 };
      };
      const first = bounds(item);
      expect(first.y - first.height / 2).toBeGreaterThanOrEqual(0);
      expect(first.y + first.height / 2).toBeLessThanOrEqual(850);
      for (const other of app.components.slice(index + 1)) {
        const second = bounds(other);
        expect(Math.abs(first.x - second.x) < (first.width + second.width) / 2 &&
          Math.abs(first.y - second.y) < (first.height + second.height) / 2).toBe(false);
      }
    }
  });

  it('does not partially move components when running or when the layout does not fit', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = Array.from({ length: 50 }, (_, i) =>
      ({ id: `r${i}`, type: 'relay_spdt' as const, x: 200, y: i * 10, label: `R${i}`, on: false, energized: false }));
    const before = app.components.map((item) => [item.x, item.y, item.rotation]);
    app.arrangeComponents();
    expect(app.components.map((item) => [item.x, item.y, item.rotation])).toEqual(before);
    expect(app.toastMessage).toContain('There is not enough space');
    app.running = true;
    app.arrangeComponents();
    expect(app.components.map((item) => [item.x, item.y, item.rotation])).toEqual(before);
    expect(app.toastMessage).toContain('Stop the simulation');
  });

  it('uses the input switches to drive relays and output lamps', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    const inputA = app.components.find((item) => item.type === 'switch' && item.label === 'a');
    const relay2 = app.components.find((item) => item.label === 'R2');
    const relay3 = app.components.find((item) => item.label === 'R3');
    const relay5 = app.components.find((item) => item.label === 'R5');
    const output = (name: string) => app.components.find((item) => item.type === 'lamp' && item.label === name);

    if (!inputA || !relay2 || !relay3 || !relay5 || !output('sum') || !output('cout')) {
      throw new Error('The example circuit must include input a, its relays, and output lamps.');
    }
    app.arrangeComponents();
    app.runSimulation();
    app.toggleSwitch(inputA);
    vi.advanceTimersByTime(1000);
    expect(relay2.energized).toBe(true);
    expect(relay3.energized).toBe(true);
    expect(relay5.energized).toBe(false);
    expect(output('sum')?.energized).toBe(true);
    expect(output('cout')?.energized).toBe(false);
  });

  it('evaluates all output lamps for every combination of inputs a, b and c', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    const inputs = new Map(app.components.filter((item) => item.type === 'switch').map((item) => [item.label, item]));
    const outputNames = ['sum', 'cout'];
    const outputs = new Map(app.components.filter((item) => item.type === 'lamp').map((item) => [item.label, item]));
    const inputA = inputs.get('a');
    const inputB = inputs.get('b');
    const inputC = inputs.get('c');

    if (!inputA || !inputB || !inputC || outputNames.some((name) => !outputs.has(name))) {
      throw new Error('The example circuit must expose all three inputs and both outputs.');
    }

    app.arrangeComponents();
    app.runSimulation();
    for (let mask = 0; mask < 8; mask++) {
      const a = Boolean(mask & 1);
      const b = Boolean(mask & 2);
      const c = Boolean(mask & 4);
      if (inputA.on !== a) app.toggleSwitch(inputA);
      if (inputB.on !== b) app.toggleSwitch(inputB);
      if (inputC.on !== c) app.toggleSwitch(inputC);
      vi.advanceTimersByTime(1000);

      const r2Com = a !== b;
      const expectedOutputs = {
        sum: c ? !r2Com : r2Com,
        cout: !r2Com ? a : c,
      };
      expect(Object.fromEntries(outputNames.map((name) => [name, outputs.get(name)?.energized])))
        .toEqual(expectedOutputs);
    }
  });

  it('switches R1 output from NC to NO when input b changes', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    const inputA = app.components.find((item) => item.type === 'switch' && item.label === 'a');
    const inputB = app.components.find((item) => item.type === 'switch' && item.label === 'b');
    const relay1 = app.components.find((item) => item.label === 'R1');

    if (!inputA || !inputB || !relay1) {
      throw new Error('The example circuit must include inputs a/b and relay R1.');
    }
    app.relayDelayMultiplier = 1;
    app.runSimulation();
    app.toggleSwitch(inputA);
    expect(relay1.energized).toBe(false);
    const ncDrawing = app.componentDrawing(relay1);

    app.toggleSwitch(inputB);
    vi.advanceTimersByTime(20);
    expect(relay1.energized).toBe(true);
    expect(app.componentDrawing(relay1)).not.toBe(ncDrawing);
  });

  it('continues to energize a two-terminal relay coil through a closed switch', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b1', type: 'battery', x: 0, y: 0, label: '24 V', on: false, energized: false },
      { id: 's1', type: 'switch', x: 0, y: 0, label: 'S1', on: false, energized: false },
      { id: 'k1', type: 'relay', x: 0, y: 0, label: 'K1', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w1', from: { id: 'b1', side: 'right' }, to: { id: 's1', side: 'left' }, energized: false },
      { id: 'w2', from: { id: 's1', side: 'right' }, to: { id: 'k1', side: 'left' }, energized: false },
      { id: 'w3', from: { id: 'k1', side: 'right' }, to: { id: 'b1', side: 'left' }, energized: false },
    ];
    const switchItem = app.components.find((item) => item.type === 'switch');
    const relay = app.components.find((item) => item.type === 'relay');

    if (!switchItem || !relay) throw new Error('The simple relay circuit must include its switch and relay.');
    app.runSimulation();
    expect(relay.energized).toBe(false);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(19);
    expect(relay.energized).toBe(false);
    vi.advanceTimersByTime(1);
    expect(relay.energized).toBe(true);
    app.toggleSwitch(switchItem);
    vi.advanceTimersByTime(9);
    expect(relay.energized).toBe(true);
    vi.advanceTimersByTime(1);
    expect(relay.energized).toBe(false);
  });

  it('moves both coil terminals together to improve visible wiring without changing the circuit', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b', type: 'battery', x: 30, y: 450, label: 'Fonte', on: false, energized: false },
      { id: 's', type: 'switch', x: 700, y: 200, label: 'S', on: false, energized: false },
      { id: 'r', type: 'relay_spdt', x: 400, y: 200, label: 'R', on: false, energized: false },
    ];
    app.wires = [
      { id: 'supply', from: { id: 'b', side: 'right' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'coil', from: { id: 's', side: 'right' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'return', from: { id: 'b', side: 'left' }, to: { id: 'r', side: 'A2' }, energized: false },
    ];
    const relay = app.components[2];
    const endpoints = JSON.stringify(app.wires.map((wire) => [wire.from, wire.to]));
    fixture.detectChanges();

    // A1 and A2 are the top-left and bottom-left holes; the switch is above, the battery below.
    expect(app.getPins(relay).find((pin) => pin.side === 'A1')?.y).toBe(26);
    expect(app.getPins(relay).find((pin) => pin.side === 'A2')?.y).toBe(133);
    expect(app.wirePath(app.wires[1]).endsWith('458.5 250')).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-id="r"] [data-side="A1"]').style.top).toBe('26px');
    expect(fixture.nativeElement.querySelector('[data-wire-id="return"]').style.left).toBe('-25px');

    app.components[1].y = 700;
    app.components[0].y = 0;
    expect(app.getPins(relay).find((pin) => pin.side === 'A1')?.y).toBe(133);
    expect(app.getPins(relay).find((pin) => pin.side === 'A2')?.y).toBe(26);
    expect(app.wirePath(app.wires[1]).endsWith('458.5 303.5')).toBe(true);
    expect(JSON.stringify(app.wires.map((wire) => [wire.from, wire.to]))).toBe(endpoints);

    app.runSimulation();
    expect(relay.energized).toBe(false);
    app.toggleSwitch(app.components[1]);
    vi.advanceTimersByTime(20);
    expect(relay.energized).toBe(true);
  });

  it('chooses coil sides using the rotated relay geometry', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 'r', type: 'relay_spdt', x: 400, y: 200, label: 'R', on: false, energized: false, rotation: 90 },
      { id: 's', type: 'switch', x: 420, y: 500, label: 'S', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 's', side: 'left' }, to: { id: 'r', side: 'A1' }, energized: false }];

    // At 90 degrees the top coil hole is on the right of the drawing, the bottom one on the left.
    app.components[1].x = 800;
    expect(app.getPins(app.components[0]).find((pin) => pin.side === 'A1')?.y).toBe(26);
    app.components[1].x = 100;
    expect(app.getPins(app.components[0]).find((pin) => pin.side === 'A1')?.y).toBe(133);
  });

  it('lets each relay pin label be edited and saves the values', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [{ id: 'r', type: 'relay_spdt', x: 200, y: 150, label: 'Relay', on: false, energized: false }];
    fixture.detectChanges();

    const pinLabels = fixture.nativeElement.querySelectorAll('.terminal-label-input') as NodeListOf<HTMLInputElement>;
    expect(pinLabels).toHaveLength(5);
    expect((fixture.nativeElement.querySelector('[data-pin-label="COM"]') as HTMLInputElement).style.left).toBe('-2px');
    expect((fixture.nativeElement.querySelector('[data-pin-label="NC"]') as HTMLInputElement).style.left).toBe('178px');
    const label = fixture.nativeElement.querySelector('.relay-label-input') as HTMLInputElement;
    expect(label.value).toBe('Relay');
    label.value = 'K1';
    label.dispatchEvent(new Event('input'));
    expect(app.components[0].label).toBe('K1');

    const coilLabel = fixture.nativeElement.querySelector('[data-pin-label="A1"]') as HTMLInputElement;
    coilLabel.value = 'Coil In';
    coilLabel.dispatchEvent(new Event('input'));
    expect(app.components[0].pinLabels?.['A1']).toBe('Coil In');
    fixture.detectChanges();
    expect(coilLabel.size).toBe('Coil In'.length);
    app.saveProject();

    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect((restored.nativeElement.querySelector('[data-pin-label="A1"]') as HTMLInputElement).value).toBe('Coil In');
  });

  it('creates a connection by dragging between terminals in select mode', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 100, y: 100, label: 'S', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 350, y: 100, label: 'L', on: false, energized: false },
    ];
    fixture.detectChanges();
    const pointerEvent = (type: string, clientX: number, clientY: number): Event => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      return event;
    };

    (fixture.nativeElement.querySelector('[data-id="s"] [data-side="right"]') as HTMLButtonElement)
      .dispatchEvent(pointerEvent('pointerdown', 150, 150));
    fixture.detectChanges();
    const preview = fixture.nativeElement.querySelector('.wire-preview') as SVGPathElement;
    const initialPreviewPath = preview.getAttribute('d');
    document.dispatchEvent(pointerEvent('pointermove', 260, 210));
    fixture.detectChanges();
    expect(preview.getAttribute('d')).not.toBe(initialPreviewPath);

    (fixture.nativeElement.querySelector('[data-id="l"] [data-side="left"]') as HTMLButtonElement)
      .dispatchEvent(pointerEvent('pointerup', 300, 150));
    fixture.detectChanges();

    expect(app.wires).toHaveLength(1);
    expect(app.wires[0]).toMatchObject({
      from: { id: 's', side: 'right' },
      to: { id: 'l', side: 'left' },
    });
    expect(app.tool).toBe('select');
    expect(fixture.nativeElement.querySelector('.wire-preview')).toBeNull();
  });

  it('moves all wires on a coil terminal together without changing their endpoints', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 'r', type: 'relay_spdt', x: 400, y: 200, label: 'R', on: false, energized: false },
      { id: 's1', type: 'switch', x: 700, y: 150, label: 'S1', on: false, energized: false },
      { id: 's2', type: 'switch', x: 700, y: 300, label: 'S2', on: false, energized: false },
      { id: 's3', type: 'switch', x: 100, y: 200, label: 'S3', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w1', from: { id: 's1', side: 'left' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'w2', from: { id: 's2', side: 'left' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'w3', from: { id: 's3', side: 'right' }, to: { id: 'r', side: 'A2' }, energized: false },
    ];

    const end = (path: string) => path.split(' ').slice(-2).join(' ');
    expect(end(app.wirePath(app.wires[0]))).toBe(end(app.wirePath(app.wires[1])));
    expect(end(app.wirePath(app.wires[2]))).not.toBe(end(app.wirePath(app.wires[0])));
    expect(app.wires.map((wire) => wire.to.side)).toEqual(['A1', 'A1', 'A2']);
  });

  it('orients connected relay coils toward one another', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 'r1', type: 'relay_spdt', x: 200, y: 200, label: 'R1', on: false, energized: false },
      { id: 'r2', type: 'relay_spdt', x: 200, y: 600, label: 'R2', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 'r1', side: 'A1' }, to: { id: 'r2', side: 'A1' }, energized: false }];

    expect(app.getPins(app.components[0]).find((pin) => pin.side === 'A1')?.y).toBe(133);
    expect(app.getPins(app.components[1]).find((pin) => pin.side === 'A1')?.y).toBe(26);
    expect(app.wirePath(app.wires[0])).toMatch(/^M 258\.5 303\.5 L .* 258\.5 650$/);
  });

  it('places the relay pins at the SRD footprint holes, seen from above', () => {
    const app = TestBed.createComponent(App).componentInstance;
    const relay = { id: 'r', type: 'relay_spdt' as const, x: 0, y: 0, label: 'R', on: false, energized: false };
    app.components = [relay];
    const pin = (side: string) => app.getPins(relay).find((entry) => entry.side === side)!;

    expect(pin('A1').x).toBe(pin('A2').x);
    expect(pin('COM').x).toBeLessThan(pin('A1').x);
    expect(pin('A1').y).toBeLessThan(pin('COM').y);
    expect(pin('COM').y).toBeLessThan(pin('A2').y);
    expect(pin('NC').x).toBeGreaterThan(88);
    expect(pin('NC').y).toBeLessThan(pin('COM').y);
    expect(pin('NO').x).toBeGreaterThan(88);
    expect(pin('NO').y).toBeGreaterThan(pin('COM').y);
    expect(app.componentSize(relay)).toEqual({ width: 176, height: 148 });
  });

  it('draws the COM blade to NC while off and to NO while energized', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    vi.useFakeTimers();
    app.components = [
      { id: 'b', type: 'battery', x: 30, y: 400, label: 'B', on: false, energized: false },
      { id: 's', type: 'switch', x: 30, y: 100, label: 'S', on: false, energized: false },
      { id: 'r', type: 'relay_spdt', x: 300, y: 100, label: 'R', on: false, energized: false },
    ];
    app.wires = [
      { id: 'w1', from: { id: 'b', side: 'right' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'w2', from: { id: 's', side: 'right' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'w3', from: { id: 'b', side: 'left' }, to: { id: 'r', side: 'A2' }, energized: false },
    ];
    fixture.detectChanges();
    const blade = () => fixture.nativeElement.querySelector('[data-id="r"] .component-symbol path').getAttribute('d') as string;

    expect(blade()).toMatch(/^M12 69H109L139 15$/);
    app.runSimulation();
    app.toggleSwitch(app.components[1]);
    vi.advanceTimersByTime(20);
    expect(app.components[2].energized).toBe(true);
    fixture.detectChanges();
    expect(blade()).toMatch(/^M12 69H109L139 123$/);
  });

  it('routes relay wires from the hole out through the near side edge', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 'r', type: 'relay_spdt', x: 400, y: 200, label: 'R', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 100, y: 400, label: 'L', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 'r', side: 'COM' }, to: { id: 'l', side: 'right' }, energized: false }];

    // COM hole (12, 79) at half scale is (450, 276.5); the left edge of the card is x = 444.
    const path = app.wirePath(app.wires[0]);
    expect(path).toMatch(/^M 450 276\.5 L 444 276\.5 /);
    expect(app.wireBlocked(app.wires[0])).toBe(false);
  });

  it('draws curved wires ending at the relay terminal coordinates', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    const relay = app.components.find((item) => item.label === 'R4');
    const lamp = app.components.find((item) => item.label === 'sum');
    const outputWire = app.wires.find((wire) => wire.from.id === relay?.id && wire.from.side === 'COM');

    if (!relay || !lamp || !outputWire) throw new Error('The example circuit must include R4 and the sum lamp.');
    const outputPin = app.getPins(relay).find((pin) => pin.side === 'COM');
    const lampPin = app.getPins(lamp).find((pin) => pin.side === 'left');

    if (!outputPin || !lampPin) throw new Error('The relay and lamp terminals must be defined.');
    const path = app.wirePath(outputWire);
    expect(path).toContain(' C ');
    expect(path.startsWith(`M ${relay.x + 126} ${relay.y + 71.5}`)).toBe(true);
    expect(path.endsWith(`${lamp.x + 34} ${lamp.y + 52.5}`)).toBe(true);
  });

  it('represents direct battery connections as polarity markers while keeping other wires visible', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b', type: 'battery', x: 30, y: 200, label: 'Fonte', on: false, energized: false },
      { id: 's', type: 'switch', x: 250, y: 100, label: 'S', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 500, y: 100, label: 'L', on: false, energized: false, rotation: 90 },
    ];
    app.wires = [
      { id: 'positive', from: { id: 'b', side: 'right' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'negative', from: { id: 'l', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
      { id: 'normal', from: { id: 's', side: 'right' }, to: { id: 'l', side: 'left' }, energized: false },
    ];
    fixture.detectChanges();

    const positive = fixture.nativeElement.querySelector('[data-wire-id="positive"]') as HTMLButtonElement;
    const negative = fixture.nativeElement.querySelector('[data-wire-id="negative"]') as HTMLButtonElement;
    expect(positive.textContent?.trim()).toBe('+');
    expect(negative.textContent?.trim()).toBe('-');
    expect(negative.style.transform).toContain('rotate(-90deg)');
    expect(fixture.nativeElement.querySelectorAll('.wire-path').length).toBe(1);
    expect(app.wirePath(app.wires[0])).toBe('');
    expect(app.wirePath(app.wires[1])).toBe('');
    expect(app.wirePath(app.wires[2])).toContain(' C ');
    expect(fixture.nativeElement.querySelectorAll('.source-polarity').length).toBe(2);

    positive.click();
    expect(app.selected).toEqual({ kind: 'wire', id: 'positive' });
    app.deleteSelection();
    expect(app.wires.map((wire) => wire.id)).toEqual(['negative', 'normal']);
    expect(app.powerConnections(app.components[1], 'left')).toEqual([]);
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.componentInstance.wires.map((wire) => wire.id)).toEqual(['negative', 'normal']);
    expect(restored.nativeElement.querySelector('[data-wire-id="negative"]')?.textContent.trim()).toBe('-');
    const loaded = restored.componentInstance;
    loaded.setTool('wire');
    loaded.handleTerminal(new MouseEvent('click'), loaded.components[1], 'left');
    loaded.handleTerminal(new MouseEvent('click'), loaded.components[0], 'right');
    expect(loaded.powerConnections(loaded.components[1], 'left').map((connection) => connection.polarity)).toEqual(['+']);
  });

  it('keeps opposite supply markers separate and leaves battery-to-battery wires visible', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b1', type: 'battery', x: 30, y: 100, label: 'B1', on: false, energized: false },
      { id: 'b2', type: 'battery', x: 30, y: 300, label: 'B2', on: false, energized: false },
      { id: 's', type: 'switch', x: 300, y: 100, label: 'S', on: false, energized: false },
    ];
    app.wires = [
      { id: 'p', from: { id: 'b1', side: 'right' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'n', from: { id: 'b1', side: 'left' }, to: { id: 's', side: 'left' }, energized: false },
      { id: 'bb', from: { id: 'b1', side: 'right' }, to: { id: 'b2', side: 'left' }, energized: false },
    ];
    fixture.detectChanges();

    const markers = fixture.nativeElement.querySelectorAll('[data-id="s"] .power-marker') as NodeListOf<HTMLButtonElement>;
    expect([...markers].map((marker) => marker.textContent?.trim())).toEqual(['+', '-']);
    expect(markers[0].style.left).not.toBe(markers[1].style.left);
    expect(fixture.nativeElement.querySelectorAll('.wire-path').length).toBe(1);
    expect(app.powerConnection(app.wires[2])).toBeUndefined();
  });

  it('hides wires to V- and V+ inputs and shows their polarity at each end instead', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.addSevenSegment();
    const first = app.selectedComponent!;
    app.addSevenSegment();
    const second = app.selectedComponent!;
    app.components.push(
      { id: 'r', type: 'relay_spdt', x: 600, y: 300, label: 'R', on: false, energized: false },
      { id: 's', type: 'switch', x: 600, y: 600, label: 'S', on: false, energized: false },
    );
    app.wires = [
      { id: 'chain', from: { id: first.id, side: 'return' }, to: { id: second.id, side: 'return' }, energized: false },
      { id: 'coil', from: { id: 'r', side: 'A1' }, to: { id: first.id, side: 'return' }, energized: false },
      { id: 'segment', from: { id: 's', side: 'right' }, to: { id: first.id, side: 'input-port-0' }, energized: false },
    ];
    (app as unknown as { changeDetector: { markForCheck(): void } }).changeDetector.markForCheck();
    fixture.detectChanges();

    expect(app.wires.map((wire) => app.hiddenConnection(wire))).toEqual([true, true, false]);
    expect(app.powerConnections(first, 'return').map((connection) => connection.polarity)).toEqual(['-', '-']);
    expect(app.powerConnections(second, 'return').map((connection) => connection.wire.id)).toEqual(['chain']);
    expect(app.powerConnections(app.getComponent('r')!, 'A1').map((connection) => connection.polarity)).toEqual(['-']);
    const markers = fixture.nativeElement.querySelectorAll('[data-id="r"] .power-marker') as NodeListOf<HTMLButtonElement>;
    expect([...markers].map((marker) => marker.textContent?.trim())).toEqual(['-']);
    expect(fixture.nativeElement.querySelectorAll('.wire-path').length).toBe(1);

    // an Input marker named V+ (as in a circuit made into a component) is a supply too
    app.components.push({ id: 'vp', type: 'input', x: 100, y: 600, label: 'V+', on: false, energized: false });
    app.wires = [...app.wires,
      { id: 'plus', from: { id: 'vp', side: 'right' }, to: { id: 'r', side: 'COM' }, energized: false },
      { id: 'plus2', from: { id: 'vp', side: 'right' }, to: { id: 'r', side: 'A2' }, energized: false },
    ];
    (app as unknown as { changeDetector: { markForCheck(): void } }).changeDetector.markForCheck();
    fixture.detectChanges();
    expect(app.wires.map((wire) => app.hiddenConnection(wire))).toEqual([true, true, false, true, true]);
    expect(app.powerConnections(app.getComponent('r')!, 'COM').map((connection) => connection.polarity)).toEqual(['+']);
    expect(app.powerConnections(app.getComponent('vp')!, 'right')).toEqual([]);
    expect(app.inputConnections(app.getComponent('r')!, 'COM')).toEqual([]);
    expect(fixture.nativeElement.querySelectorAll('.wire-path').length).toBe(1);
  });

  it('shows a battery-connected input name at each destination without changing the circuit', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b', type: 'battery', x: 30, y: 200, label: 'B', on: false, energized: false },
      { id: 'i', type: 'input', x: 200, y: 100, label: 'S1', on: false, energized: false },
      { id: 's', type: 'switch', x: 400, y: 100, label: 'S', on: false, energized: false },
      { id: 'l', type: 'lamp', x: 700, y: 100, label: 'L', on: false, energized: false },
      { id: 'u', type: 'input', x: 200, y: 300, label: 'Unpowered', on: false, energized: false },
    ];
    app.wires = [
      { id: 'supply', from: { id: 'i', side: 'left' }, to: { id: 'b', side: 'right' }, energized: false },
      { id: 'input-wire', from: { id: 's', side: 'left' }, to: { id: 'i', side: 'right' }, energized: false },
      { id: 'load', from: { id: 's', side: 'right' }, to: { id: 'l', side: 'left' }, energized: false },
      { id: 'return', from: { id: 'l', side: 'right' }, to: { id: 'b', side: 'left' }, energized: false },
      { id: 'unpowered', from: { id: 'u', side: 'right' }, to: { id: 's', side: 'right' }, energized: false },
    ];
    fixture.detectChanges();
    const label = fixture.nativeElement.querySelector('[data-id="s"] [data-wire-id="input-wire"]') as HTMLButtonElement;
    expect(label.textContent?.trim()).toBe('S1');
    expect(app.wirePath(app.wires[1])).toBe('');
    expect(app.wirePath(app.wires[4])).not.toBe('');
    expect(fixture.nativeElement.querySelectorAll('.wire-path')).toHaveLength(2);
    (fixture.nativeElement.querySelector('[data-id="i"]') as HTMLElement).click();
    fixture.detectChanges();
    const name = fixture.nativeElement.querySelector('input[aria-label="Label"], input.text-input') as HTMLInputElement;
    name.value = 'Signal';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-id="s"] [data-wire-id="input-wire"]')?.textContent.trim()).toBe('Signal');
    app.runSimulation();
    app.toggleSwitch(app.components[2]);
    expect(app.components[3].energized).toBe(true);
    app.runSimulation();
    app.saveProject();
    const restored = TestBed.createComponent(App);
    restored.detectChanges();
    expect(restored.nativeElement.querySelector('[data-wire-id="input-wire"]')?.textContent.trim()).toBe('Signal');
    restored.destroy();

    (fixture.nativeElement.querySelector('[data-id="i"] [data-wire-id="supply"]') as HTMLButtonElement).click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-wire-id="input-wire"]')).toBeNull();
    expect(app.wirePath(app.wires.find((wire) => wire.id === 'input-wire')!)).not.toBe('');
    fixture.destroy();
  });

  it('keeps input labels distinct, selectable, and separate from battery polarity markers', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 'b', type: 'battery', x: 30, y: 100, label: 'B', on: false, energized: false },
      { id: 'i1', type: 'input', x: 200, y: 100, label: 'A', on: false, energized: false },
      { id: 'i2', type: 'input', x: 200, y: 300, label: 'B input', on: false, energized: false },
      { id: 'r', type: 'relay_spdt', x: 500, y: 200, label: 'R', on: false, energized: false, rotation: 90 },
    ];
    app.wires = [
      { id: 'p1', from: { id: 'b', side: 'right' }, to: { id: 'i1', side: 'left' }, energized: false },
      { id: 'p2', from: { id: 'i2', side: 'left' }, to: { id: 'b', side: 'right' }, energized: false },
      { id: 'direct', from: { id: 'b', side: 'left' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'named1', from: { id: 'i1', side: 'right' }, to: { id: 'r', side: 'A1' }, energized: false },
      { id: 'named2', from: { id: 'r', side: 'A1' }, to: { id: 'i2', side: 'right' }, energized: false },
    ];
    fixture.detectChanges();
    const group = fixture.nativeElement.querySelector('[data-id="r"] .input-marker-group') as HTMLElement;
    expect(group.style.transform).toContain('rotate(-90deg)');
    expect([...group.querySelectorAll('button')].map((button) => button.textContent?.trim())).toEqual(['A', 'B input']);
    expect(group.style.left).not.toBe((fixture.nativeElement.querySelector('[data-wire-id="direct"]') as HTMLElement).style.left);
    (fixture.nativeElement.querySelector('[data-wire-id="named2"]') as HTMLButtonElement).click();
    expect(app.selected).toEqual({ kind: 'wire', id: 'named2' });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    fixture.detectChanges();
    expect(app.wires.some((wire) => wire.id === 'named2')).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-wire-id="named1"]')?.textContent.trim()).toBe('A');
    fixture.destroy();
  });

  it('takes a local rounded detour around a component and updates when it moves', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 50, y: 100, label: 'S', on: false, energized: false },
      { id: 'obstacle', type: 'lamp', x: 240, y: 100, label: 'O', on: false, energized: false },
      { id: 't', type: 'lamp', x: 450, y: 100, label: 'T', on: false, energized: false },
      { id: 'far', type: 'lamp', x: 1100, y: 700, label: 'F', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 's', side: 'right' }, to: { id: 't', side: 'left' }, energized: false }];
    const wire = app.wires[0];
    const path = app.wirePath(wire);
    const tokens = path.match(/[MLC]|-?\d+(?:\.\d+)?/g);
    if (!tokens) throw new Error('The wire must have a path.');
    const samples: Array<{ x: number; y: number }> = [];
    let current = { x: 0, y: 0 };
    let firstTangent: { x: number; y: number } | undefined;
    let lastTangent: { x: number; y: number } | undefined;
    for (let index = 0; index < tokens.length;) {
      const command = tokens[index++];
      if (command === 'M') {
        current = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
        samples.push(current);
      } else if (command === 'L' || command === 'C') {
        const first = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
        const second = command === 'C'
          ? { x: Number(tokens[index++]), y: Number(tokens[index++]) }
          : first;
        const end = command === 'C'
          ? { x: Number(tokens[index++]), y: Number(tokens[index++]) }
          : first;
        const start = current;
        firstTangent ??= { x: first.x - start.x, y: first.y - start.y };
        const lastControl = command === 'C' ? second : start;
        lastTangent = { x: end.x - lastControl.x, y: end.y - lastControl.y };
        for (let step = 1; step <= 20; step++) {
          const t = step / 20;
          samples.push(command === 'C'
            ? { x: (1 - t) ** 3 * start.x + 3 * (1 - t) ** 2 * t * first.x +
                3 * (1 - t) * t ** 2 * second.x + t ** 3 * end.x,
              y: (1 - t) ** 3 * start.y + 3 * (1 - t) ** 2 * t * first.y +
                3 * (1 - t) * t ** 2 * second.y + t ** 3 * end.y }
            : { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) });
        }
        current = end;
      } else {
        throw new Error(`Unexpected path command: ${command}`);
      }
    }

    expect(app.wireBlocked(wire)).toBe(false);
    expect(path).toContain(' C ');
    expect(path).not.toContain(' L ');
    expect(samples.some((point) => point.x > 274 && point.x < 342 && point.y > 123.5 && point.y < 170.5)).toBe(false);
    expect(Math.max(...samples.map((point) => point.y))).toBeLessThan(250);
    expect(Math.max(...samples.map((point) => point.x))).toBeLessThanOrEqual(484);
    expect(samples[0]).toEqual({ x: 152, y: 152.5 });
    expect(samples.at(-1)).toEqual({ x: 484, y: 152.5 });
    expect(firstTangent?.y).toBe(0);
    expect(firstTangent?.x).toBeGreaterThan(0);
    expect(lastTangent?.y).toBe(0);
    expect(lastTangent?.x).toBeGreaterThan(0);

    app.components[1].y = 300;
    const updated = app.wirePath(wire);
    expect(updated).not.toBe(path);
    expect(updated).toMatch(/^M 152 152\.5 C .* 484 152\.5$/);
  });

  it('uses a continuous curve between unobstructed terminals with the correct tangents', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 50, y: 100, label: 'S', on: false, energized: false },
      { id: 't', type: 'lamp', x: 450, y: 260, label: 'T', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 's', side: 'right' }, to: { id: 't', side: 'left' }, energized: false }];
    const path = app.wirePath(app.wires[0]);
    const values = path.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
    if (!values) throw new Error('The wire must contain a cubic Bézier curve.');

    expect(path).toMatch(/^M [^C]+ C [^L]+$/);
    expect(values).toHaveLength(8);
    const [startX, startY, control1X, control1Y, control2X, control2Y, endX, endY] = values;
    expect([startX, startY, endX, endY]).toEqual([152, 152.5, 484, 312.5]);
    expect(control1X).toBeGreaterThan(startX);
    expect(control1Y).toBe(startY);
    expect(control2X).toBeLessThan(endX);
    expect(control2Y).toBe(endY);
    expect(app.wireBlocked(app.wires[0])).toBe(false);
  });

  it('aligns the curve with terminals on rotated components', () => {
    const app = TestBed.createComponent(App).componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 50, y: 100, label: 'S', on: false, energized: false, rotation: 90 },
      { id: 't', type: 'lamp', x: 450, y: 300, label: 'T', on: false, energized: false, rotation: 90 },
    ];
    app.wires = [{ id: 'w', from: { id: 's', side: 'right' }, to: { id: 't', side: 'left' }, energized: false }];
    const values = app.wirePath(app.wires[0]).match(/-?\d+(?:\.\d+)?/g)?.map(Number);
    if (!values || values.length !== 8) throw new Error('The wire must contain one cubic Bézier curve.');

    const [startX, startY, control1X, control1Y, control2X, control2Y, endX, endY] = values;
    expect([startX, startY, endX, endY]).toEqual([112.5, 181, 512.5, 313]);
    expect(control1X).toBe(startX);
    expect(control1Y).toBeGreaterThan(startY);
    expect(control2X).toBe(endX);
    expect(control2Y).toBeLessThan(endY);
  });

  it('marks a blocked terminal visibly and recovers after moving the obstruction', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    app.components = [
      { id: 's', type: 'switch', x: 50, y: 100, label: 'S', on: false, energized: false },
      { id: 'obstacle', type: 'lamp', x: 130, y: 100, label: 'O', on: false, energized: false },
      { id: 't', type: 'lamp', x: 450, y: 100, label: 'T', on: false, energized: false },
    ];
    app.wires = [{ id: 'w', from: { id: 's', side: 'right' }, to: { id: 't', side: 'left' }, energized: false }];
    fixture.detectChanges();

    expect(app.wireBlocked(app.wires[0])).toBe(true);
    expect(fixture.nativeElement.querySelector('.wire-path.blocked title')?.textContent)
      .toContain('Move them apart');
    app.components[1].y = 300;
    expect(app.wireBlocked(app.wires[0])).toBe(false);
  });

  it('drops fixed waypoints from older saved projects', () => {
    localStorage.setItem('rele-lab-project', JSON.stringify({
      version: 1,
      components: [
        { id: 'c-1', type: 'battery', x: 80, y: 170, label: 'Battery' },
        { id: 'c-2', type: 'lamp', x: 300, y: 170, label: 'Lamp' },
      ],
      wires: [{
        id: 'w-1',
        from: { id: 'c-1', side: 'right' },
        to: { id: 'c-2', side: 'left' },
        via: [{ x: 190, y: 90 }],
      }],
    }));

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const wire = fixture.componentInstance.wires[0];

    if (!wire) throw new Error('The saved project must include its wire.');
    expect('via' in wire).toBe(false);
  });

  it('rotates a selected component by 90 degrees with the R key', async () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    await app.fetchExample('full-adder.json');
    fixture.detectChanges();
    const switchItem = app.components.find((item) => item.type === 'switch');
    const switchWire = app.wires.find((wire) => wire.from.id === switchItem?.id && wire.from.side === 'right');

    if (!switchItem || !switchWire) throw new Error('The example circuit must include a switch and its output wire.');
    const originalPath = app.wirePath(switchWire);
    app.selected = { kind: 'component', id: switchItem.id };
    app.onKeyDown(new KeyboardEvent('keydown', { key: 'r' }));

    expect(switchItem.rotation).toBe(90);
    expect(app.wirePath(switchWire)).not.toBe(originalPath);
    expect(app.wirePath(switchWire).startsWith(`M ${switchItem.x + 62.5} ${switchItem.y + 81}`)).toBe(true);
    const rotatedFixture = TestBed.createComponent(App);
    rotatedFixture.componentInstance.components = [switchItem];
    rotatedFixture.detectChanges();
    const componentElement = rotatedFixture.nativeElement.querySelector(`[data-id="${switchItem.id}"]`) as HTMLElement;
    expect(componentElement.style.transform).toContain('scale(0.5)');
    expect(componentElement.style.getPropertyValue('--counter-rotation')).toBe('-90deg');
  });
});
