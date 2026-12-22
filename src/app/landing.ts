import { Component } from '@angular/core';
import { track } from './track';

// Relative links, so they resolve against <base href> (/relay-sim/ on GitHub Pages, / locally).
@Component({
  selector: 'app-root',
  standalone: true,
  template: `
    <header class="topbar">
      <span class="brand">Relay Lab</span>
      <span class="top-spacer"></span>
      <a class="github-link" href="https://github.com/primo-malvado/relay-sim" target="_blank" rel="noopener noreferrer">GitHub</a>
    </header>
    <main class="landing">
      <h1>Simulate relay circuits in your browser</h1>
      <p class="intro">
        Relay Lab is a relay circuit editor and simulator. Nothing to install: open it, draw a circuit and run it.
      </p>
      <section class="featured">
        <h2>A whole computer made of relays</h2>
        <p>An 8-bit CPU built from 761 simulated relays, with an ALU, four registers, a program counter, microcode and
          32 bytes of switch memory. It runs a Fibonacci program and shows the result on 7-segment digits.</p>
        <p class="featured-actions">
          <a class="top-action primary" href="editor/?example=cpu-fibonacci" (click)="track('example-cpu-fibonacci')">Run the relay computer</a>
          <a href="examples/cpu-fibonacci/">How it works</a>
        </p>
      </section>
      <h2>What the simulator does</h2>
      <ul class="features">
        <li><strong>Draw.</strong> Drag batteries, switches, NO and NC push buttons, SPDT relays, lamps and clocks onto the workbench and wire their terminals.</li>
        <li><strong>Simulate with real timing.</strong> Relays take 20 ms to pull in and 10 ms to release, and you hear each one click. The Delay selector slows everything down by up to 1000×.</li>
        <li><strong>Generate from a truth table.</strong> Paste a truth table in File &gt; From truth table… and get the smallest relay circuit that computes it, with switches for the inputs and lamps for the outputs. It works for small tables, about 3 inputs and 2 outputs.</li>
        <li><strong>Reuse.</strong> Turn a circuit into your own component with Create from circuit, and use it inside other circuits.</li>
        <li><strong>Save and share.</strong> Export a circuit as a JSON file and import it again later, in any browser.</li>
      </ul>
      <h2>Start with an example</h2>
      <ol class="steps">
        @for (step of steps; track step.example; let i = $index) {
          <li class="step">
            <span class="step-number" aria-hidden="true">{{ i + 1 }}</span>
            <h3>{{ step.title }}</h3>
            <p>{{ step.text }}</p>
            <a class="top-action primary" [href]="'editor/?example=' + step.example" (click)="track('example-' + step.example)">Open in the editor</a>
          </li>
        }
      </ol>
      <p class="empty-editor"><a href="editor/" (click)="track('editor-empty')">Open an empty editor</a></p>
      <h2>Example circuits explained</h2>
      <ul class="explained">
        <li><a href="examples/cpu-fibonacci/">An 8-bit relay computer that computes Fibonacci</a></li>
        <li><a href="examples/alu-74181/">A 74181-style ALU bit made of relays</a></li>
        <li><a href="examples/full-adder/">A relay full adder</a></li>
        <li><a href="examples/counter/">A 4-bit binary counter made of relays</a></li>
        <li><a href="examples/logic-gates/">Logic gates made of relays: AND, OR, NOR, XOR, NAND</a></li>
        <li><a href="examples/latch-memory/">One bit of memory: a relay latch</a></li>
      </ul>
    </main>
  `,
  styles: `
    :host { display: block; min-height: 100vh; }
    .topbar { display: flex; height: 62px; }
    .landing { max-width: 980px; margin: 0 auto; padding: 48px 22px 64px; }
    h1 { margin: 0 0 14px; font-size: 34px; letter-spacing: -.6px; }
    .intro { max-width: 640px; margin: 0 0 32px; color: #3c4658; font-size: 16px; line-height: 1.55; }
    h2 { margin: 0 0 14px; font-size: 20px; }
    .features { display: grid; gap: 10px; max-width: 720px; margin: 0 0 40px; padding-left: 20px; color: #3c4658; font-size: 15px; line-height: 1.5; }
    .features strong { color: var(--ink); }
    .steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; margin: 0; padding: 0; list-style: none; }
    .step { display: flex; flex-direction: column; gap: 8px; padding: 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); box-shadow: var(--shadow); }
    .step-number { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; color: #fff; background: var(--accent); font-weight: 700; }
    h3 { margin: 4px 0 0; font-size: 17px; }
    .step p { flex: 1; margin: 0; color: #3c4658; font-size: 14px; line-height: 1.5; }
    .step .top-action { justify-content: center; text-decoration: none; }
    .empty-editor { margin-top: 28px; font-size: 14px; }
    .empty-editor a { color: var(--accent); }
    .featured { max-width: 720px; margin: 0 0 40px; padding: 22px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); box-shadow: var(--shadow); }
    .featured p { margin: 0 0 14px; color: #3c4658; font-size: 15px; line-height: 1.5; }
    .featured-actions { display: flex; align-items: center; gap: 18px; margin: 0 !important; }
    .featured-actions .top-action { text-decoration: none; }
    .featured-actions a:not(.top-action) { color: var(--accent); }
    .explained { display: grid; gap: 6px; padding-left: 20px; font-size: 15px; }
    .explained a { color: var(--accent); }
  `,
})
export class Landing {
  readonly track = track;
  readonly steps = [
    { example: 'relay-lamp', title: 'A relay switches a lamp', text: 'Flip the switch: current flows through the coil, the relay closes, and the lamp lights.' },
    { example: 'logic-gates', title: 'Logic gates from relays', text: 'Two switches and four relays make AND, OR, NOR, XOR and NAND.' },
    { example: 'latch-memory', title: 'Memory: a latch', text: 'One relay that holds itself on remembers a bit until you press reset.' },
    { example: 'counter', title: 'A counter', text: 'A clock and a chain of relays count up in binary on a row of lamps.' },
  ];
}
