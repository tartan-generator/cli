import { TartanArgs } from "../program.js";
import { loadConfig, TartanConfig } from "../util/config.js";
import {
    useOutput,
    TestableCommandModule,
    formatError,
} from "../util/outputs.js";
import { inspect } from "node:util";
import {
    ContextTreeNode,
    loadContextTreeNode,
    NullTransport,
    ProcessedNode,
    processNode,
    ResolvedNode,
    resolveNode,
    finalizeNode,
    outputNode,
    OutputtedNode,
    FinalizedNode,
    BuildResult,
} from "@tartan/core";
import { createLogger, Logger } from "winston";
import { renderTree } from "../util/tree.js";
import path, { basename } from "node:path";
import { TartanPhase } from "../util/misc.js";
import prettyBytes from "pretty-bytes";
import fs from "fs/promises";

export type ShowCommandArgs = {
    phase: PastParticiplePhaseName;
};

const phaseMap = {
    discovered: "discovery",
    processed: "processing",
    resolved: "resolving",
    finalized: "finalizing",
    outputted: "output",
} as const;
export type PastParticiplePhaseName = keyof typeof phaseMap;

export default <TestableCommandModule<{}, TartanArgs & ShowCommandArgs>>{
    command: "show [phase]",
    describe: "Show the context tree after various phases of the build process",
    builder: (yargs) => {
        yargs.positional("phase", {
            describe: "The phase to show the state of the tree after.",
            choices: <PastParticiplePhaseName[]>[
                "discovered",
                "processed",
                "resolved",
                "finalized",
                "outputted",
            ],
            type: "string",
            default: "discovered",
        });
    },
    handler: async (args, output) => {
        const { logger, stdout } = useOutput(output);
        const config: TartanConfig = await loadConfig(args, logger);
        logger.debug(`using config\n${inspect(config, { colors: true })}`);

        try {
            const baseLogger = createLogger({
                transports: [new NullTransport()], // supress core logs by default
            });

            // check if there's a tree in existence
            let buildResult: BuildResult;
            if (
                await fs
                    .access(path.join(config.outputDirectory, "buildinfo.json"))
                    .then(() => true)
                    .catch(() => false)
            ) {
                buildResult = await fs
                    .readFile(
                        path.join(config.outputDirectory, "buildinfo.json"),
                    )
                    .then((buf) => JSON.parse(buf.toString()));
            } else {
                throw `No build found at ${config.outputDirectory}`;
            }

            const tree = buildResult[args.phase];
            const rendered: string = renderTree(
                tree,
                getTransformFuncForPhase(phaseMap[args.phase]),
            );

            stdout.write(
                `Showing context tree at [${path.normalize(path.relative(".", config.sourceDirectory))}] after ${phaseMap[args.phase]}:\n\n`,
            );
            stdout.write(rendered);
            stdout.write("\n");
        } catch (err: any) {
            logger.error(formatError(err));
        }
    },
};

type PhaseResult = {
    discovery: ContextTreeNode;
    processing: ProcessedNode;
    resolving: ResolvedNode;
    finalizing: FinalizedNode;
    output: OutputtedNode;
};
function getTransformFuncForPhase<P extends TartanPhase>(
    phase: P,
): (
    node: PhaseResult[P],
    parent?: PhaseResult[P],
) => { value: string; children: PhaseResult[P][] } {
    if (phase === "discovery") {
        return ((node: ContextTreeNode, parent?: ContextTreeNode) => ({
            value: `${parent ? path.relative(parent.path, node.path) : "[root]"} (${node.type})`,
            children: node.children.toSorted((a, b) =>
                basename(a.path) > basename(b.path) ? 1 : -1,
            ),
        })) as any;
    } else if (phase === "processing") {
        return ((node: ProcessedNode, parent?: ProcessedNode) => {
            let value: string = "";

            value += parent ? path.relative(parent.path, node.path) : "[root]";
            if (node.outputPath)
                value += ` → ${path.normalize(node.outputPath)}`;
            value += ` (${node.type})`;
            if (node.derived) value += " (derived)";

            return {
                value,
                children: node.children.toSorted((a, b) => {
                    if (a.derived === b.derived) {
                        return basename(a.path) > basename(b.path) ? 1 : -1;
                    } else {
                        return a.derived ? -1 : 1; // `a` should come before `b` if it's a derived node
                    }
                }),
            };
        }) as any;
    } else if (phase === "resolving") {
        return ((node: ResolvedNode, parent?: ResolvedNode) => {
            let value: string = "";
            value += parent
                ? path.relative(parent.outputPath, node.outputPath)
                : "[root]";
            value += ` (${node.type})`;
            if (node.derived) value += " (derived)";

            return {
                value,
                children: node.children.toSorted((a, b) => {
                    if (a.derived === b.derived) {
                        return basename(a.path) > basename(b.path) ? 1 : -1;
                    } else {
                        return a.derived ? -1 : 1; // `a` should come before `b` if it's a derived node
                    }
                }),
            };
        }) as any;
    } else if (phase === "finalizing") {
        return ((node: FinalizedNode, parent?: FinalizedNode) => {
            let value: string = "";
            value += parent
                ? path.relative(parent.outputPath, node.outputPath)
                : "[root]";
            if (node.size)
                value += ` - ${prettyBytes(node.size, { space: false })}`;
            value += ` (${node.type})`;
            if (node.derived) value += " (derived)";

            return {
                value,
                children: node.children.toSorted((a, b) => {
                    if (a.derived === b.derived) {
                        return basename(a.path) > basename(b.path) ? 1 : -1;
                    } else {
                        return a.derived ? -1 : 1; // `a` should come before `b` if it's a derived node
                    }
                }),
            };
        }) as any;
    } else if (phase === "output") {
        return ((node: OutputtedNode, parent?: OutputtedNode) => {
            let value: string;
            if (node.size) {
                const prettyOutputSize = prettyBytes(node.size, {
                    space: false,
                });
                value = `${parent ? path.relative(parent.path, node.path) : "[root]"} - ${prettyOutputSize} (${node.type})`;
            } else {
                value = `${parent ? path.relative(parent.path, node.path) : "[root]"} (${node.type})`;
            }
            return {
                value,
                children: node.children.toSorted((a, b) => {
                    if (a.type === b.type) {
                        return basename(a.path) > basename(b.path) ? 1 : -1;
                    } else {
                        return a.type === "file" ? -1 : 1; // files before directories
                    }
                }),
            };
        }) as any;
    } else {
        throw "invalid phase";
    }
}
async function getTreeAfterPhase<P extends TartanPhase>(
    phase: P,
    config: TartanConfig,
    baseLogger: Logger,
): Promise<PhaseResult[P]> {
    const node: ContextTreeNode = await loadContextTreeNode({
        directory: config.sourceDirectory,
        rootContext: config.rootContext,
        baseLogger,
    });
    if (phase === "discovery") return node as any;

    const processed: ProcessedNode = await processNode({
        node,
        rootContext: config.rootContext,
        sourceDirectory: config.sourceDirectory,
        baseLogger,
    });
    if (phase === "processing") return processed as any;

    const resolved: ResolvedNode = resolveNode(processed);
    if (phase === "resolving") return resolved as any;

    const finalized: FinalizedNode = await finalizeNode({
        node: resolved,
        sourceDirectory: config.sourceDirectory,
    });
    if (phase === "finalizing") return finalized as any;

    const outputted: OutputtedNode = await outputNode(
        finalized,
        config.outputDirectory,
    );
    return outputted as any;
}
