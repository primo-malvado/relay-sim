import type { RelayCircuit, TruthRow } from "./relay-optimizer.mjs";

export const RELAY_SIM_EDITOR: string;
export interface RelaySimProject {
  version: 1;
  name: string;
  relayDelayMultiplier: 1;
  components: { id: string; type: string; x: number; y: number; label: string; on: false; energized: false; rotation: 0 }[];
  wires: { id: string; from: { id: string; side: string }; to: { id: string; side: string }; energized: false }[];
}
export function toRelaySim(circuit: RelayCircuit, data: TruthRow[], labels?: string[], outputLabels?: string[], name?: string): RelaySimProject;
export function relaySimUrl(project: RelaySimProject, editor?: string): string;
