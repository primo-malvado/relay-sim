export type Bit = 0 | 1;

export interface TruthRow {
  i: Bit[];
  o: Bit[];
}

export type SignalMask = number | bigint;
export type CoilRestrictions = number[] | Array<Record<number, number[]>>;

export type RelayOperation =
  | { kind: "split"; c: SignalMask; f: SignalMask; nc: SignalMask; no: SignalMask; sources?: { c: string; f: string } }
  | { kind: "mux"; c: SignalMask; no: SignalMask; nc: SignalMask; out: SignalMask; sources?: { c: string; no: string; nc: string } };

export interface RelayCircuit {
  relayCount: number;
  operations: RelayOperation[];
  relayLines: string[];
  outputLines: string[];
  signalNames: Record<string, string>;
  outputSources?: string[];
  sourceNames?: Record<string, string>;
}

export interface SearchStats {
  expandedStates: number;
  uniqueStates: number;
  candidateTransitions: number;
  statsByDepth?: Array<{
    depth: number;
    expanded: number;
    generated: number;
    candidateTransitions?: number;
    uniqueStates: number;
  }>;
}

export interface SearchResult {
  found: boolean;
  optimal: boolean;
  circuit?: RelayCircuit;
  solutions?: RelayCircuit[];
  reason?: string;
  stats: SearchStats;
  maxRelays: number | undefined;
}

export interface OptimizeOptions {
  data: TruthRow[];
  labels?: string[];
  outputLabels?: string[];
  maxRelays?: number;
  maxStates?: number;
  /** Heap usage that interrupts the search (default: 512 MiB); measured in Node and Chrome only. */
  maxHeapBytes?: number;
  /** true preserves the old restriction against reusing the selector signal on NO/NC. */
  strictDistinctPorts?: boolean;
  forbiddenCoilInputs?: CoilRestrictions;
  restrictedOutputs?: number[];
}

export function maskFromColumn(data: TruthRow[], column: number): SignalMask;
export function maskFromOutput(data: TruthRow[], outputIndex: number): SignalMask;
export function optimizeRelayCircuit(options: OptimizeOptions): SearchResult;
export function validateRelayCircuit(
  data: TruthRow[],
  circuit: Pick<RelayCircuit, "operations"> & Partial<Pick<RelayCircuit, "outputSources">>,
  options?: { forbiddenCoilInputs?: CoilRestrictions; restrictedOutputs?: number[] }
): { valid: boolean; errors: string[] };
export function formatSolution(result: SearchResult, data: TruthRow[], labels?: string[], outputLabels?: string[]): string;
