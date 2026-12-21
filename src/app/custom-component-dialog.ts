import { Component, input, OnInit, output } from '@angular/core';
import { CircuitComponent, CircuitWire, typeName } from './circuit';
import { arrayMembers } from './custom-pins';

/** Create custom component: choose the components that go into the box and its name. */
@Component({
  selector: 'app-custom-component-dialog',
  standalone: true,
  template: `
    <div class="modal-backdrop">
      <section class="custom-editor" role="dialog" aria-modal="true" aria-labelledby="custom-editor-title">
        <h2 id="custom-editor-title">Create custom component</h2>
        <p>Choose the components to include. Selected Input and Output markers and arrays become the box terminals. Connections between selected components are kept.</p>
        <label class="field-label" for="custom-name">Component name</label>
        <input id="custom-name" class="text-input" maxlength="64" [value]="name"
          (input)="name = $any($event.target).value">
        <div class="custom-selection-actions">
          <button type="button" (click)="selectAll(true)">Select all</button>
          <button type="button" (click)="selectAll(false)">Clear selection</button>
        </div>
        <div class="custom-editor-list">
          @for (item of components(); track item.id) {
            <div class="custom-editor-item">
              <label><input type="checkbox" [checked]="selection.has(item.id)"
                (change)="toggle(item.id, $any($event.target).checked)"> {{ item.label }} · {{ typeName(item) }} ({{ item.id }})</label>
              @if (selection.has(item.id) && arrayGroupDescription(item); as description) {
                <div class="marker-help">{{ description }}</div>
              }
              @if (selection.has(item.id) && (item.type === 'input' || item.type === 'output') && !isMarkerConnectedToSelection(item)) {
                <div class="custom-marker-warning">Circuit side is not connected to a selected component.</div>
              }
            </div>
          }
        </div>
        <div class="custom-editor-actions">
          <button class="state-button" (click)="closed.emit()">Cancel</button>
          <button class="state-button" (click)="save.emit({ name, selection })">Save component</button>
        </div>
      </section>
    </div>
  `,
})
export class CustomComponentDialog implements OnInit {
  readonly components = input.required<CircuitComponent[]>();
  readonly wires = input.required<CircuitWire[]>();
  /** The name the dialog starts with: the project's name. */
  readonly initialName = input.required<string>();
  /** The page validates and saves; it closes the dialog when the component was saved. */
  readonly save = output<{ name: string; selection: ReadonlySet<string> }>();
  readonly closed = output<void>();
  readonly typeName = typeName;
  name = '';
  selection = new Set<string>();

  ngOnInit(): void {
    this.name = this.initialName();
    this.selectAll(true);
  }

  toggle(id: string, checked: boolean): void {
    if (checked) this.selection.add(id);
    else this.selection.delete(id);
  }

  selectAll(selectAll: boolean): void {
    this.selection = new Set(selectAll ? this.components().map((item) => item.id) : []);
  }

  isMarkerConnectedToSelection(item: CircuitComponent): boolean {
    const side = item.type === 'input' ? 'right' : 'left';
    return this.wires().some((wire) =>
      (wire.from.id === item.id && wire.from.side === side && this.selection.has(wire.to.id)) ||
      (wire.to.id === item.id && wire.to.side === side && this.selection.has(wire.from.id)),
    );
  }

  arrayGroupDescription(item: CircuitComponent): string | null {
    const members = arrayMembers(item.custom);
    return members ? `Exposed ${members[0].direction} group: ${item.label.trim()} [${members.length}]` : null;
  }
}
