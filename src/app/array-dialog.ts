import { Component, input, model, output } from '@angular/core';

/** The indexes of a new input, output or lamp array, or of a placed one being resized. */
@Component({
  selector: 'app-array-dialog',
  standalone: true,
  template: `
    <div class="modal-backdrop">
      <section class="custom-editor" role="dialog" aria-modal="true" aria-labelledby="array-editor-title">
        <h2 id="array-editor-title">{{ kind() === 'input' ? 'Input array' : kind() === 'output' ? 'Output array' : 'Lamp array' }}</h2>
        <p>Enter the indexes for the individual terminals; their number is the size of the array. They must match the indexes of the group you connect to.</p>
        @if (resizing()) {
          <p>Connections to indexes that remain are kept; connections to removed indexes are deleted.</p>
        }
        <label class="field-label" for="array-indexes">Indexes (2–32, comma-separated)</label>
        <input id="array-indexes" class="text-input" [value]="indexes()" (input)="indexes.set($any($event.target).value)">
        <div class="custom-editor-actions array-editor-actions">
          <button type="button" class="state-button" (click)="closed.emit()">Cancel</button>
          <button type="button" class="state-button" (click)="apply.emit()">{{ resizing() ? 'Apply' : 'Add array' }}</button>
        </div>
      </section>
    </div>
  `,
})
export class ArrayDialog {
  readonly kind = input.required<'input' | 'output' | 'lamp'>();
  readonly resizing = input.required<boolean>();
  /** The comma-separated indexes as typed; the page parses them on apply. */
  readonly indexes = model.required<string>();
  readonly apply = output<void>();
  readonly closed = output<void>();
}
