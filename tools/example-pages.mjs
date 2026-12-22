#!/usr/bin/env node
// Writes one static, indexable page per showcase example to public/examples/<slug>/index.html,
// and public/sitemap.xml. Static HTML so search engines read it without running the app.
// Each slug must be a name the editor's fetchExample accepts (src/app/app.ts).
//
// Usage: npm run pages:examples

import { mkdirSync, writeFileSync } from 'node:fs';

const SITE = 'https://primo-malvado.github.io/relay-sim/';

const pages = [
  {
    slug: 'cpu-fibonacci',
    title: 'An 8-bit relay computer that computes Fibonacci',
    description: 'A working 8-bit CPU built from 761 simulated relays: ALU, registers, program counter, microcoded control unit and 32 bytes of switch memory. It runs a Fibonacci program in your browser.',
    body: `
      <p>This is a complete computer made only of relays, switches and lamps. Open it, press the clock and watch it
      run a program that prints the Fibonacci sequence on three 7-segment digits: 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233.
      It stops when the next number no longer fits in 8 bits.</p>
      <h2>What is inside</h2>
      <ul>
        <li><strong>761 relays</strong> once every sub-circuit is expanded.</li>
        <li>An <strong>8-bit ALU</strong> (add, sub, inc, dec, and, or, xor, not) with carry and zero flags.</li>
        <li>Four 8-bit registers, <strong>A, B, C and D</strong>, on a shared bus.</li>
        <li>A <strong>5-bit program counter</strong> and an instruction decoder.</li>
        <li>A <strong>microcoded control unit</strong> that steps each instruction through its phases.</li>
        <li><strong>32 bytes of memory</strong> made of 256 switches: you can flip the bits of the program by hand.</li>
        <li>A relay <strong>double dabble</strong> converter and 7-segment decoder that show register C in decimal.</li>
      </ul>
      <h2>The program</h2>
<pre><code>        load b, 1       ; A = 0, B = 1
loop:   add             ; C = A + B
        load a, b       ; A = B
        load b, c       ; B = C
        jnc loop        ; repeat while the sum fits in 8 bits
        load c, a       ; overflow: show the last number that fit
        halt</code></pre>
      <p>The instruction set has halt, clc/sec, jumps (jmp, jc, jnc, jz, jnz), the ALU operations and two forms of load.
      The program is written in assembly and turned into switch positions by the assembler in the
      <a href="https://github.com/primo-malvado/relay-sim">repository</a>.</p>
      <h2>Built from smaller parts</h2>
      <p>Every block is a custom component made from relays, and you can open each one in the editor. Start smaller with the
      <a href="../full-adder/">full adder</a>, the <a href="../alu-74181/">ALU bit</a> and the <a href="../counter/">counter</a>.</p>`,
  },
  {
    slug: 'alu-74181',
    title: 'A 74181-style ALU bit made of relays',
    description: 'One bit of an arithmetic logic unit modelled on the 74181, built from 9 relays. Select the function with S0–S3 and M and watch the result and carry lamps.',
    body: `
      <p>The 74181 was the classic ALU chip of the 1970s. This circuit builds one bit of an ALU in the same spirit from
      <strong>9 relays</strong>: eight switches set the inputs, two lamps show the result.</p>
      <h2>Inputs and outputs</h2>
      <ul>
        <li><strong>a</strong> and <strong>b</strong>: the two operand bits.</li>
        <li><strong>c</strong>: the carry in.</li>
        <li><strong>s0, s1, s2, s3</strong> and <strong>m</strong>: choose the function, with m selecting logic or arithmetic, as on the 74181.</li>
        <li><strong>f</strong>: the result lamp. <strong>c_out</strong>: the carry out, for chaining bits into a wider ALU.</li>
      </ul>
      <p>Chain eight of these and you have the ALU of the <a href="../cpu-fibonacci/">8-bit relay computer</a>.
      For the simplest arithmetic circuit, see the <a href="../full-adder/">full adder</a>.</p>`,
  },
  {
    slug: 'full-adder',
    title: 'A relay full adder',
    description: 'Add three bits with 5 relays: inputs a, b and carry in, outputs sum and carry out. Simulate the relay full adder in your browser.',
    body: `
      <p>A full adder adds three bits: <strong>a</strong>, <strong>b</strong> and a carry in <strong>c</strong>. It
      outputs a <strong>sum</strong> bit and a <strong>carry out</strong>. This one uses <strong>5 relays</strong>,
      three switches and two lamps.</p>
      <h2>Try it</h2>
      <p>Flip the switches and check the lamps against the truth table: the sum lamp lights when an odd number of inputs are on,
      the carry lamp when at least two are on.</p>
      <h2>Where it leads</h2>
      <p>Chain full adders and you can add whole numbers. Add function selection and you get an
      <a href="../alu-74181/">ALU bit</a>, the heart of the <a href="../cpu-fibonacci/">relay computer</a>.</p>`,
  },
  {
    slug: 'counter',
    title: 'A 4-bit binary counter made of relays',
    description: 'A clock and 16 relays count from 0 to 15 in binary on four lamps. Watch and hear a relay counter work in your browser.',
    body: `
      <p>A clock ticks and a chain of <strong>16 relays</strong> counts up in binary on <strong>four lamps</strong>,
      from 0 to 15 and back to 0.</p>
      <h2>Try it</h2>
      <p>Start the clock and watch the lamps count. Use the Delay selector to slow the relays down and follow each one as it
      pulls in (20 ms) and releases (10 ms).</p>
      <p>A counter that holds an address is a program counter: the <a href="../cpu-fibonacci/">relay computer</a> uses one
      to step through its memory. For a single bit of memory, see the <a href="../latch-memory/">latch</a>.</p>`,
  },
  {
    slug: 'logic-gates',
    title: 'Logic gates made of relays: AND, OR, NOR, XOR, NAND',
    description: 'Two switches and four relays make AND, OR, NOR, XOR and NAND gates at once. See how relay logic works in your browser.',
    body: `
      <p>Before transistors, logic was built with relays. Here two switches, <strong>a</strong> and <strong>b</strong>, drive
      <strong>four relays</strong>, and five lamps show <strong>AND, OR, NOR, XOR and NAND</strong> of the two inputs at once.</p>
      <h2>How it works</h2>
      <p>A relay contact in series with another gives AND; contacts in parallel give OR. The normally closed contact of a
      relay inverts its input, which turns AND into NAND and OR into NOR.</p>
      <p>Next: combine gates into a <a href="../full-adder/">full adder</a>, or feed an output back to an input to build
      <a href="../latch-memory/">memory</a>.</p>`,
  },
  {
    slug: 'latch-memory',
    title: 'One bit of memory: a relay latch',
    description: 'A single relay that holds itself on remembers a bit. Press set, press reset: the simplest relay memory, simulated in your browser.',
    body: `
      <p>One relay, one lamp and two push buttons. Press <strong>set</strong> (normally open) and the relay pulls in; one of
      its own contacts keeps its coil powered, so it stays on after you let go. Press <strong>reset</strong> (normally
      closed) to break that path and the relay drops out.</p>
      <h2>Why it matters</h2>
      <p>This self-holding circuit is a bit of memory: the basic idea behind every register, including the four in the
      <a href="../cpu-fibonacci/">relay computer</a>.</p>
      <p>See also the <a href="../logic-gates/">relay logic gates</a> and the <a href="../counter/">counter</a>.</p>`,
  },
];

const escape = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const page = ({ slug, title, description, body }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escape(title)} — Relay Lab</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <link rel="canonical" href="${SITE}examples/${slug}/">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${SITE}examples/${slug}/">
  <link rel="icon" href="../../favicon.ico">
  <link rel="stylesheet" href="../style.css">
  <script data-goatcounter="https://relaylab.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
</head>
<body>
  <header><a class="brand" href="../../">Relay Lab</a><a href="https://github.com/primo-malvado/relay-sim">GitHub</a></header>
  <main>
    <h1>${escape(title)}</h1>
    <p><a class="open" href="../../editor/?example=${slug}">Open in the simulator</a></p>
    ${body.trim()}
    <p><a class="open" href="../../editor/?example=${slug}">Open in the simulator</a></p>
    <nav aria-label="More examples">
      <h2>More relay circuits</h2>
      <ul>
${pages.filter((other) => other.slug !== slug).map((other) => `        <li><a href="../${other.slug}/">${escape(other.title)}</a></li>`).join('\n')}
      </ul>
    </nav>
  </main>
</body>
</html>
`;

for (const p of pages) {
  mkdirSync(`public/examples/${p.slug}`, { recursive: true });
  writeFileSync(`public/examples/${p.slug}/index.html`, page(p));
}

const urls = ['', ...pages.map((p) => `examples/${p.slug}/`)];
writeFileSync('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}
</urlset>
`);

export { pages };
