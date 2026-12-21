import { maskFromColumn, maskFromOutput } from "./relay-optimizer.mjs";

export const RELAY_SIM_EDITOR = "https://primo-malvado.github.io/relay-sim/editor/";

// Converts an optimizeRelayCircuit circuit into a relay-sim project (version 1).
// Wiring follows relay-sim's conventions: battery right = +, left = -; switch left <- +,
// right = input; coil A1 <- signal, A2 -> -; lamp left <- output, right -> -.
export function toRelaySim(circuit, data, labels = [], outputLabels = [], name = "Optimized circuit") {
  const components = [];
  const wires = [];
  const add = (type, label, x, y) => {
    const id = `c-${components.length + 1}`;
    components.push({ id, type, x, y, label, on: false, energized: false, rotation: 0 });
    return id;
  };
  const connect = (from, to) => {
    if (from && to) wires.push({ id: `w-${wires.length + 1}`, from, to, energized: false });
  };

  const battery = add("battery", "5 V", 12, 12);
  const plus = { id: battery, side: "right" };
  const minus = { id: battery, side: "left" };
  // ref -> terminal. "zero" stays unconnected: a floating terminal is logic 0.
  const refs = new Map([["one", plus], ["zero", null]]);
  const byMask = new Map();
  const offer = (mask, ref) => { if (!byMask.has(String(mask))) byMask.set(String(mask), ref); };

  data[0].i.forEach((_, index) => {
    const id = add("switch", labels[index] ?? `I${index}`, 12, 140 + index * 120);
    connect(plus, { id, side: "left" });
    refs.set(`i${index}`, { id, side: "right" });
    offer(maskFromColumn(data, index), `i${index}`);
  });
  offer(data.length > 32 ? 0n : 0, "zero");
  offer(data.length > 32 ? (1n << BigInt(data.length)) - 1n : 2 ** data.length - 1, "one");

  // Circuits from the restricted searches name each source; the others only give masks, and
  // any producer of a mask computes the same function, so the earliest one is used.
  const source = (op, field) => {
    const ref = op.sources?.[field] ?? byMask.get(String(op[field]));
    if (ref === undefined) throw new Error(`No source for ${field} of a ${op.kind} relay.`);
    return refs.get(ref);
  };
  circuit.operations.forEach((op, index) => {
    const id = add("relay_spdt", `R${index + 1}`, 260 + Math.floor(index / 4) * 260, 140 + (index % 4) * 200);
    connect(source(op, "c"), { id, side: "A1" });
    connect(minus, { id, side: "A2" });
    if (op.kind === "split") {
      connect(source(op, "f"), { id, side: "COM" });
      refs.set(`r${index}nc`, { id, side: "NC" });
      refs.set(`r${index}no`, { id, side: "NO" });
      offer(op.nc, `r${index}nc`);
      offer(op.no, `r${index}no`);
    } else {
      connect(source(op, "nc"), { id, side: "NC" });
      connect(source(op, "no"), { id, side: "NO" });
      refs.set(`r${index}out`, { id, side: "COM" });
      offer(op.out, `r${index}out`);
    }
  });

  const lampX = 260 + Math.ceil(circuit.operations.length / 4) * 260;
  data[0].o.forEach((_, index) => {
    const id = add("lamp", outputLabels[index] ?? `Y${index}`, lampX, 140 + index * 120);
    const ref = circuit.outputSources?.[index] ?? byMask.get(String(maskFromOutput(data, index)));
    connect(refs.get(ref), { id, side: "left" });
    connect({ id, side: "right" }, minus);
  });

  return { version: 1, name, relayDelayMultiplier: 1, components, wires };
}

// The project travels in the URL fragment, which the browser never sends to a server.
// shortcut: plain base64url JSON with no compression, ~100 bytes per wire; compress if links get too long.
export function relaySimUrl(project, editor = RELAY_SIM_EDITOR) {
  const bytes = new TextEncoder().encode(JSON.stringify(project));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const base64url = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${editor}#circuit=${base64url}`;
}
