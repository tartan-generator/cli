import { TartanArgs } from "../program.js";
import { loadConfig, TartanConfig } from "../util/config.js";
import {
    useOutput,
    TestableCommandModule,
    formatError,
} from "../util/outputs.js";
import { inspect } from "node:util";
import {
    SerializedContextTreeNode,
    SerializedProcessedNode,
    SerializedResolvedNode,
    SerializedOutputtedNode,
    SerializedFinalizedNode,
    SerializedBuildResult,
} from "@tartan/core";
import { getBuildResult } from "../util/tree.js";
import { renderTree } from "../util/pretty.js";
import path from "node:path";
import { CompletedPhaseName, phaseMap, PhaseName } from "../util/misc.js";
import prettyBytes from "pretty-bytes";

export type ShowCommandArgs = {
    phase?: CompletedPhaseName;
};

export default <TestableCommandModule<{}, TartanArgs & ShowCommandArgs>>{
    command: "show [phase]",
    describe: "Show the context tree after various phases of the build process",
    builder: (yargs) => {
        yargs.positional("phase", {
            describe: "The phase to show the state of the tree after.",
            choices: <CompletedPhaseName[]>[
                "discovered",
                "processed",
                "resolved",
                "finalized",
                "outputted",
            ],
            type: "string",
        });
    },
    handler: async (args, output) => {
        const { logger, stdout } = useOutput(output, args.verbose);
        const config: TartanConfig = await loadConfig(args, logger);
        logger.debug(`using config\n${inspect(config)}`);

        try {
            // check if there's a tree in existence
            const [buildResult, success] = await getBuildResult(config, logger);

            const RED = "\x1b[31m";
            const GREEN = "\x1b[32m";
            const RESET = "\x1b[0m";

            stdout.write(
                `${success ? `${GREEN}Successfull` : `${RED}Failed`} Build${RESET}`,
            );

            if (!success)
                stdout.write(
                    ` (during ${phaseMap[["discovered", "processed", "resolved", "finalized", "outputted"].find((name) => !(name in buildResult)) as keyof typeof phaseMap]} phase)`,
                );
            stdout.write("\n");
            stdout.write("\n");
            //stdout.write("=".repeat(success ? 17 : 12) + "\n");
            stdout.write(
                `source at ${path.relative(".", config.sourceDirectory)}\n`,
            );
            stdout.write(
                `output at ${path.relative(".", config.outputDirectory)}\n`,
            );
            //stdout.write("\n");

            stdout.write("\n");

            if (!args.phase) {
                const nodeCounts = buildResult.discovered
                    ? {
                          total: 0,
                          page: 0,
                          asset: 0,
                          handoff: 0,
                          container: 0,
                      }
                    : {
                          total: -1,
                          page: -1,
                          asset: -1,
                          handoff: -1,
                          container: -1,
                      };
                const derivedNodeCounts = buildResult.processed
                    ? {
                          total: 0,
                          page: 0,
                          asset: 0,
                          handoff: 0,
                          container: 0,
                      }
                    : {
                          total: -1,
                          page: -1,
                          asset: -1,
                          handoff: -1,
                          container: -1,
                      };
                const queue: (
                    | SerializedProcessedNode
                    | SerializedContextTreeNode
                )[] = buildResult.processed
                    ? [buildResult.processed]
                    : buildResult.discovered
                      ? [buildResult.discovered]
                      : [];
                for (const node of queue) {
                    let derived = "derived" in node && node.derived ? 1 : 0;

                    nodeCounts.total++;
                    derivedNodeCounts.total += derived;
                    if (node.type === "page" || node.type === "page.file") {
                        nodeCounts.page++;
                        derivedNodeCounts.page += derived;
                    } else if (node.type === "asset") {
                        nodeCounts.asset++;
                        derivedNodeCounts.asset += derived;
                    } else if (
                        node.type === "handoff" ||
                        node.type === "handoff.file"
                    ) {
                        nodeCounts.handoff++;
                        derivedNodeCounts.handoff += derived;
                    } else if (node.type === "container") {
                        nodeCounts.container++;
                        derivedNodeCounts.container += derived;
                    }

                    node.children.forEach((child) => queue.push(child));
                }

                // if both unknown "?", if derived unkown ">=X"
                const display = renderTree(
                    {
                        value: `${nodeCounts.total === -1 ? `${RED}?${RESET}` : derivedNodeCounts.total === -1 ? `${nodeCounts.total}${RED}?${RESET}` : `${nodeCounts.total}`} node${nodeCounts.total != 1 ? "s" : ""}`,
                        children: (<(keyof typeof nodeCounts)[]>[
                            "page",
                            "asset",
                            "handoff",
                            "container",
                        ])
                            .filter(
                                (key) =>
                                    nodeCounts[key] != 0 ||
                                    derivedNodeCounts[key] != 0,
                            ) // zero is known amount, negative is unkonwn, so cant be count > 0
                            .map((key) => ({
                                value: `${nodeCounts[key] === -1 ? `${RED}?${RESET}` : derivedNodeCounts[key] === -1 ? `${nodeCounts[key] || ""}${RED}?${RESET}` : `${nodeCounts[key]}`} ${key}${nodeCounts[key] != 1 ? "s" : ""}`,
                                //value: `${nodeCounts[key] === -1 ? RED + "?" + RESET : nodeCounts[key]} ${key}${nodeCounts[key] != 1 ? "s" : ""}`,
                                children:
                                    derivedNodeCounts[key] != 0
                                        ? [
                                              {
                                                  value: `${derivedNodeCounts[key] === -1 ? RED + "?" + RESET : derivedNodeCounts[key]} derived`,
                                                  children: [],
                                              },
                                          ]
                                        : [],
                            })),
                    },
                    undefined,
                    {
                        branch: " - ",
                        lastBranch: " - ",
                        buffer: "  ",
                        lastBuffer: "  ",
                    },
                ).join("\n");
                stdout.write(display + "\n");
            } else {
                const phase:
                    | SerializedBuildResult[keyof SerializedBuildResult]
                    | undefined = buildResult[args.phase];

                if (phase) {
                    const rendered: string = renderTree(
                        phase,
                        getTransformFuncForPhase(phaseMap[args.phase]),
                    ).join("\n");

                    stdout.write(
                        `context tree after ${phaseMap[args.phase]} phase:\n\n`,
                    );
                    stdout.write(rendered);
                    stdout.write("\n");
                } else {
                    stdout.write(
                        `${RED}== nothing to show for ${phaseMap[args.phase]} phase ==${RESET}\n`,
                    );
                }
            }
        } catch (err: any) {
            logger.error(formatError(err));
        }
    },
};

type PhaseResult = {
    discovery: SerializedContextTreeNode;
    processing: SerializedProcessedNode;
    resolving: SerializedResolvedNode;
    finalizing: SerializedFinalizedNode;
    output: SerializedOutputtedNode;
};
function getTransformFuncForPhase<P extends PhaseName>(
    phase: P,
): (
    node: PhaseResult[P],
    parent?: PhaseResult[P],
) => { value: string; children: PhaseResult[P][] } {
    if (phase === "discovery") {
        return ((
            node: SerializedContextTreeNode,
            parent?: SerializedContextTreeNode,
        ) => ({
            value: `${parent ? path.relative(parent.path, node.path) : "[root]"} (${node.type})`,
            children: node.children.toSorted((a, b) =>
                path.basename(a.path) > path.basename(b.path) ? 1 : -1,
            ),
        })) as any;
    } else if (phase === "processing") {
        return ((
            node: SerializedProcessedNode,
            parent?: SerializedProcessedNode,
        ) => {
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
                        return path.basename(a.path) > path.basename(b.path)
                            ? 1
                            : -1;
                    } else {
                        return a.derived ? -1 : 1; // `a` should come before `b` if it's a derived node
                    }
                }),
            };
        }) as any;
    } else if (phase === "resolving") {
        return ((
            node: SerializedResolvedNode,
            parent?: SerializedResolvedNode,
        ) => {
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
                        return path.basename(a.path) > path.basename(b.path)
                            ? 1
                            : -1;
                    } else {
                        return a.derived ? -1 : 1; // `a` should come before `b` if it's a derived node
                    }
                }),
            };
        }) as any;
    } else if (phase === "finalizing") {
        return ((
            node: SerializedFinalizedNode,
            parent?: SerializedFinalizedNode,
        ) => {
            let value: string = "";
            value += parent
                ? path.relative(parent.outputPath, node.outputPath)
                : "[root]";
            if (node.size !== undefined)
                value += ` - ${prettyBytes(node.size, { space: false })}`;
            value += ` (${node.type})`;
            if (node.derived) value += " (derived)";

            return {
                value,
                children: node.children.toSorted((a, b) => {
                    if (a.derived === b.derived) {
                        return path.basename(a.path) > path.basename(b.path)
                            ? 1
                            : -1;
                    } else {
                        return a.derived ? -1 : 1; // `a` should come before `b` if it's a derived node
                    }
                }),
            };
        }) as any;
    } else if (phase === "output") {
        return ((
            node: SerializedOutputtedNode,
            parent?: SerializedOutputtedNode,
        ) => {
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
                        return path.basename(a.path) > path.basename(b.path)
                            ? 1
                            : -1;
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
