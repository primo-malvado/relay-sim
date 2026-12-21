import { ChangeDetectorRef, Component, HostListener, input, model, output } from '@angular/core';
import { parseTruthTable } from './optimizer/csv.mjs';
import { optimizeRelayCircuit } from './optimizer/relay-optimizer.mjs';
import { toRelaySim } from './optimizer/relay-sim.mjs';
import { track } from './track';

/** File > From truth table…: the smallest relay circuit for a CSV truth table replaces the circuit. */
@Component({
  selector: 'app-truth-table-dialog',
  standalone: true,
  template: `
    <div class="modal-backdrop">
      <section class="custom-editor" role="dialog" aria-modal="true" aria-labelledby="truth-table-title">
        <h2 id="truth-table-title">Circuit from a truth table</h2>
        <p>One row per line, values separated by commas. The first line names the columns, and a <code>|</code> column separates the inputs (switches) from the outputs (lamps). The current circuit is replaced by the smallest relay circuit found.</p>
        <label class="field-label" for="truth-table-text">Truth table (CSV)</label>
        <textarea id="truth-table-text" class="text-input truth-table-input" rows="12" spellcheck="false"
          [value]="text()" [disabled]="busy"
          (input)="text.set($any($event.target).value)"></textarea>
        @if (error) {
          <p class="custom-marker-warning" role="alert">{{ error }}</p>
        }
        <div class="custom-editor-actions">
          <button class="state-button" [disabled]="busy" (click)="closed.emit()">Cancel</button>
          <button class="state-button" [disabled]="busy" (click)="generate()">
            {{ busy ? 'Searching…' : 'Generate circuit' }}
          </button>
        </div>
      </section>
    </div>
  `,
})
export class TruthTableDialog {
  /** The table, kept by the page so it is still there when the dialog opens again. */
  readonly text = model.required<string>();
  /** Loads the generated project like an imported file; false when it is not valid. */
  readonly apply = input.required<(project: unknown) => boolean>();
  /** The circuit replaced the old one; the message says how many relays it has. */
  readonly generated = output<string>();
  readonly closed = output<void>();
  busy = false;
  error = '';

  constructor(private readonly changeDetector: ChangeDetectorRef) {}

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !this.busy) this.closed.emit();
  }

  generate(): void {
    track('truth-table');
    this.error = '';
    this.busy = true;
    // shortcut: the search runs on the main thread and freezes the page for up to ~10 s; move it to a Web Worker if that bothers users.
    // The delay lets the dialog show "Searching…" before the page freezes.
    setTimeout(() => {
      try {
        const { data, labels, outputLabels } = parseTruthTable(this.text());
        // 300,000 states is about 200 MB, safe in browsers that do not report heap usage.
        const result = optimizeRelayCircuit({ data, labels, outputLabels, maxStates: 300_000 });
        if (!result.found || !result.circuit) {
          this.error = `${result.reason ?? 'No circuit found.'} The exact search only handles small tables (about 3 inputs and 2 outputs).`;
          return;
        }
        if (!this.apply()(toRelaySim(result.circuit, data, labels, outputLabels, 'From truth table'))) {
          this.error = 'The generated circuit is not valid.';
          return;
        }
        this.generated.emit(`${result.circuit.relayCount} relays${result.optimal ? ', the proven minimum' : ''}. Start the simulation and flip the switches.`);
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.busy = false;
        this.changeDetector.markForCheck();
      }
    }, 50);
  }
}
