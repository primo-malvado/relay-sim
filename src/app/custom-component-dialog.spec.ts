import { TestBed } from '@angular/core/testing';
import { CustomComponentDialog } from './custom-component-dialog';
import { CircuitComponent, CircuitWire } from './circuit';

describe('CustomComponentDialog', () => {
  const relay = { id: 'r', type: 'relay_spdt', label: 'R1', x: 0, y: 0, on: false, energized: false } as CircuitComponent;
  const marker = { id: 'm', type: 'output', label: 'F', x: 0, y: 0, on: false, energized: false } as CircuitComponent;
  const wire = { id: 'w', from: { id: 'r', side: 'NO' }, to: { id: 'm', side: 'left' }, energized: false } as CircuitWire;

  function open() {
    const fixture = TestBed.createComponent(CustomComponentDialog);
    fixture.componentRef.setInput('components', [relay, marker]);
    fixture.componentRef.setInput('wires', [wire]);
    fixture.componentRef.setInput('initialName', 'Module');
    fixture.detectChanges();
    return fixture;
  }

  it('starts with the project name and every component selected, and saves what is chosen', () => {
    const fixture = open();
    const dialog = fixture.componentInstance;
    const saved: { name: string; selection: ReadonlySet<string> }[] = [];
    dialog.save.subscribe((event) => saved.push(event));
    expect((fixture.nativeElement.querySelector('#custom-name') as HTMLInputElement).value).toBe('Module');
    const boxes = fixture.nativeElement.querySelectorAll('input[type="checkbox"]') as NodeListOf<HTMLInputElement>;
    expect([...boxes].map((box) => box.checked)).toEqual([true, true]);
    boxes[1].click();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    buttons.find((button) => button.textContent?.includes('Save'))!.click();
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Module');
    expect([...saved[0].selection]).toEqual(['r']);
  });

  it('warns when a selected marker is not connected to the selection', () => {
    const fixture = open();
    const dialog = fixture.componentInstance;
    expect(dialog.isMarkerConnectedToSelection(marker)).toBe(true);
    dialog.toggle('r', false);
    expect(dialog.isMarkerConnectedToSelection(marker)).toBe(false);
  });
});
