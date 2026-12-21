import type { TruthRow } from "./relay-optimizer.mjs";

export function parseTruthTable(text: string): { data: TruthRow[]; labels: string[]; outputLabels: string[] };
