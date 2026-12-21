import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { optimizeRelayCircuit } from "./relay-optimizer.mjs";
import { toRelaySim, relaySimUrl } from "./relay-sim.mjs";
import { parseTruthTable } from "./csv.mjs";

// Minimal relay-sim semantics: terminals joined by wires, closed switches and relay contacts.
function lampsFor(project, inputs) {
  const byLabel = type => project.components.filter(c => c.type === type);
  const battery = byLabel("battery")[0].id;
  const switches = byLabel("switch");
  const relays = byLabel("relay_spdt");
  let energized = new Set();
  for (let round = 0; round <= relays.length + 1; round++) {
    const links = project.wires.map(w => [`${w.from.id}.${w.from.side}`, `${w.to.id}.${w.to.side}`]);
    switches.forEach((s, i) => { if (inputs[i]) links.push([`${s.id}.left`, `${s.id}.right`]); });
    for (const r of relays) links.push([`${r.id}.COM`, `${r.id}.${energized.has(r.id) ? "NO" : "NC"}`]);
    const live = new Set([`${battery}.right`]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [a, b] of links) {
        if (live.has(a) !== live.has(b)) { live.add(a); live.add(b); grew = true; }
      }
    }
    assert.ok(!live.has(`${battery}.left`), "short circuit between + and -");
    const next = new Set(relays.filter(r => live.has(`${r.id}.A1`)).map(r => r.id));
    if ([...next].join() === [...energized].join()) {
      return byLabel("lamp").map(l => (live.has(`${l.id}.left`) ? 1 : 0));
    }
    energized = next;
  }
  throw new Error("relay states did not settle");
}

function assertSimulates(data, circuit, labels, outLabels) {
  const project = toRelaySim(circuit, data, labels, outLabels);
  for (const row of data) assert.deepEqual(lampsFor(project, row.i), row.o, `inputs ${row.i}`);
  return project;
}

test("BFS full adder simulates correctly as a relay-sim project", () => {
  const { data, labels, outputLabels } = parseTruthTable(
    readFileSync(new URL("../../../tools/examples/full-adder.csv", import.meta.url), "utf8"));
  const result = optimizeRelayCircuit({ data, labels, outputLabels });
  const project = assertSimulates(data, result.circuit, labels, outputLabels);
  assert.equal(project.components.filter(c => c.type === "relay_spdt").length, 5);
  assert.deepEqual(project.components.filter(c => c.type === "lamp").map(c => c.label), ["cout", "sum"]);
});

test("coil-restricted circuits use the named sources", () => {
  const data = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, c0]) => ({ i: [a, c0], o: [a ^ c0, a & c0] }));
  const result = optimizeRelayCircuit({ data, forbiddenCoilInputs: [{ 1: [1] }], maxRelays: 2 });
  assert.ok(result.circuit.outputSources, "expected a referenced circuit");
  assertSimulates(data, result.circuit, ["a", "c0"], ["sum", "carry"]);
});

test("relaySimUrl round-trips the project through the URL fragment", () => {
  const project = { version: 1, name: "Olá ⚡", components: [], wires: [] };
  const url = relaySimUrl(project);
  assert.match(url, /^https:\/\/primo-malvado\.github\.io\/relay-sim\/editor\/#circuit=[A-Za-z0-9_-]+$/);
  const encoded = url.split("#circuit=")[1];
  assert.deepEqual(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")), project);
});
