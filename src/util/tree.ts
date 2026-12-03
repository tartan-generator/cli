import {
    SerializedContextTreeNode,
    SerializedFinalizedNode,
    SerializedOutputtedNode,
    SerializedProcessedNode,
    SerializedResolvedNode,
    TartanConfig,
} from "@tartan/core";
import { Logger } from "pino";
import {
    ContextTreeNode,
    ProcessedNode,
    ResolvedNode,
    OutputtedNode,
    FinalizedNode,
    SerializedBuildResult,
} from "@tartan/core";
import path from "node:path";
import { phaseMap, PhaseName } from "../util/misc.js";
import fs from "fs/promises";

export type FormattableNode = {
    value: string;
    children: FormattableNode[];
};

/**
 * @returns A possibly partial build result and a boolean indicating if the build was successful
 */
export async function getBuildResult(
    config: TartanConfig,
    logger: Logger,
): Promise<[Partial<SerializedBuildResult>, boolean]> {
    // check if there's a tree in existence
    logger.debug("checking for buildstatus file in output directory");
    const buildStatus: "failed" | "completed" | "ongoing" | undefined = await fs
        .readFile(path.join(config.outputDirectory, "buildstatus"))
        .then((buff) => buff.toString() as "failed" | "completed" | "ongoing")
        .catch(() => undefined);
    if (buildStatus === "completed") {
        const buildResult: SerializedBuildResult = await fs
            .readFile(path.join(config.outputDirectory, "buildinfo.json"))
            .then((buf) => JSON.parse(buf.toString()));
        return [buildResult, true];
    } else if (buildStatus === "failed") {
        logger.debug("found a failed build, attempting to reconstruct tree");
        const logs: any[] = await fs
            .readFile(path.join(config.outputDirectory, "buildlogs"))
            .then((buff) => buff.toString().split("\n"))
            .then((lines) =>
                lines
                    .slice(0, lines.length - 1)
                    .map((line) => JSON.parse(line)),
            );

        const rootPhaseResultLogs = logs.filter(
            (log) => log.phaseResult && log.nodePath === ".",
        );
        const buildResult = rootPhaseResultLogs.reduce(
            (prev, curr) => ({
                ...prev,
                [phaseMap[curr.phase as keyof typeof phaseMap]]:
                    curr.phaseResult,
            }),
            {},
        );
        return [buildResult, false];
    } else {
        throw `No build found at ${config.outputDirectory}`;
    }
}

export class BuildNotFoundError extends Error {
    name = "BuildNotFoundError";
    constructor(
        public readonly buildPath: string,
        options?: ErrorOptions,
    ) {
        super(`Build not found at ${buildPath}`, options);
    }
}
