/**
 * used to invert phase names (past participle to current participle and vice versa)
 */
export const phaseMap = {
    discovered: "discovery",
    processed: "processing",
    resolved: "resolving",
    finalized: "finalizing",
    outputted: "output",
    discovery: "discovered",
    processing: "processed",
    resolving: "resolved",
    finalizing: "finalized",
    output: "outputted",
} as const;
export type PhaseName =
    | "discovery"
    | "processing"
    | "resolving"
    | "finalizing"
    | "output";
export type CompletedPhaseName =
    | "discovered"
    | "processed"
    | "resolved"
    | "finalized"
    | "outputted";
