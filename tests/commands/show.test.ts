import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeTempFiles } from "../util/fs.js";
import { TartanContextFile } from "@tartan/core";
import build from "../../src/commands/build.js";
import show, { ShowCommandArgs } from "../../src/commands/show.js";
import { ArgumentsCamelCase } from "yargs";
import { TartanArgs } from "../../src/program.js";
import { PassThrough } from "node:stream";
import { mockConfig, voidStream } from "../util/mocks.js";
import path from "node:path";
import { text } from "node:stream/consumers";
import fs from "fs/promises";
import pino from "pino";
import { CompletedPhaseName, PhaseName } from "../../src/util/misc.js";

describe("the show command", () => {
    const fakeDirStructure: { [key: string]: string } = {
        "src/index": "hello world",
        // have to set default context because of an upstream bug
        "src/tartan.context.default.json": JSON.stringify(<TartanContextFile>{
            pageMode: "file",
            pageSource: "index",
            pagePattern: "*",
        }),
        "src/sub-page/index": "hello world",
        "src/sub-page/derived": "hello world",
        "src/sub-page/tartan.context.json": JSON.stringify(<TartanContextFile>{
            sourceProcessors: ["./processor.js"],
            pagePattern: "",
        }),
        "src/sub-page/processor.js": `
        export default {
            process: async (input) => ({
                processedContents: await input.getSourceBuffer(),
                outputPath: "sub/page",
                dependencies: ["./derived"]
            })
        }
        `,

        // Assets
        "src/assets/tartan.context.default.json": JSON.stringify(<
            TartanContextFile
        >{ pageMode: "asset", pagePattern: "asset*" }),
        "src/assets/asset-a": "hello world",
        "src/assets/asset-a.context.json": JSON.stringify(<TartanContextFile>{
            assetProcessors: { "*": ["./pa.js"] },
        }),
        "src/assets/pa.js": `export default {process: async (params) => ({
            processedContents: await params.getSourceBuffer(),
            outputPath: "image-a"
        })}`,
        "src/assets/asset-b": "hello world",
        "src/assets/asset-b.context.json": JSON.stringify(<TartanContextFile>{
            assetProcessors: { "*": ["./pb.js"] },
        }),
        "src/assets/pb.js": `export default {process: async (params) => ({
            processedContents: await params.getSourceBuffer(),
            outputPath: "image-b"
        })}`,
        "src/assets/sub-assets/asset": "hello world",
        "src/assets/sub-assets/asset.context.json": JSON.stringify(<
            TartanContextFile
        >{
            assetProcessors: { "*": ["./p.js"] },
        }),
        "src/assets/sub-assets/p.js": `export default {process: async (params) => ({
            processedContents: await params.getSourceBuffer(),
            outputPath: "font"
        })}`,

        // Handoff page
        "src/handoff/tartan.context.json": JSON.stringify(<TartanContextFile>{
            pageMode: "handoff",
            handoffHandler: "./handler.js",
        }),
        "src/handoff/handler.js": `
        import fs from "fs/promises";
        import path from "node:path";

        export default {
            finalize: async (params) => {
                await fs.mkdir(path.join(params.stagingDirectory, "finalized"))
                await fs.writeFile(path.join(params.stagingDirectory, "finalized", "index.html"), "hello world")
                await fs.writeFile(path.join(params.stagingDirectory, "finalized", "asset"), "hello world")
            }
        }`,
    };

    let tmpDir: string = "";
    beforeAll(async () => {
        tmpDir = path.resolve(await fs.mkdtemp(".tmp/test-"));
        await makeTempFiles(fakeDirStructure, tmpDir);
        const mock = mockConfig({
            sourceDirectory: path.join(tmpDir, "src"),
            outputDirectory: path.join(tmpDir, "dist"),
            rootContext: {
                pageMode: "directory",
                pageSource: "index",
            },
        });
        await mock(
            null as unknown as TartanArgs,
            null as unknown as pino.Logger,
        );

        await build.handler(
            {
                config: "",
            } as ArgumentsCamelCase<TartanArgs>,
            {
                logger: pino(voidStream),
                stdout: voidStream,
            },
        );
    });

    beforeEach(() => {
        mockConfig({
            sourceDirectory: path.join(tmpDir, "src"),
            outputDirectory: path.join(tmpDir, "dist"),
            rootContext: {
                pageMode: "directory",
                pageSource: "index",
            },
        });
    });

    async function getOutput(tmpDir: string, phase: CompletedPhaseName) {
        const stdout: PassThrough = new PassThrough();
        (
            show.handler(
                {
                    phase: phase,
                } as ArgumentsCamelCase<TartanArgs & ShowCommandArgs>,
                {
                    logger: pino(voidStream),
                    stdout,
                },
            ) as Promise<void>
        ).then(() => stdout.end());

        const output: string = await text(stdout);
        return output;
    }

    it("should show general build stats when no phase specified", async () => {
        const expected: string = `
\x1b[32mSuccessfull Build\x1b[0m

source at ${path.relative("", path.join(tmpDir, "src"))}
output at ${path.relative("", path.join(tmpDir, "dist"))}

9 nodes
 - 2 pages
 - 4 assets
   - 1 derived
 - 1 handoff
 - 2 containers
        `;
    });

    it("should render the tree correctly (after discovery)", async () => {
        const expected: string = `
\x1b[32mSuccessfull Build\x1b[0m

source at ${path.relative("", path.join(tmpDir, "src"))}
output at ${path.relative("", path.join(tmpDir, "dist"))}

context tree after discovery phase:

[root] (page)
├── assets (container)
│   ├── asset-a (asset)
│   ├── asset-b (asset)
│   └── sub-assets (container)
│       └── asset (asset)
├── handoff (handoff)
└── sub-page (page)
`.slice(1); // trim leading newline
        const output = await getOutput(tmpDir, "discovered");

        expect(output).toBe(expected);
    });

    it("should render the tree correctly (after processing)", async () => {
        const expected: string = `
\x1b[32mSuccessfull Build\x1b[0m

source at ${path.relative("", path.join(tmpDir, "src"))}
output at ${path.relative("", path.join(tmpDir, "dist"))}

context tree after processing phase:

[root] (page)
├── assets (container)
│   ├── asset-a → image-a (asset)
│   ├── asset-b → image-b (asset)
│   └── sub-assets (container)
│       └── asset → font (asset)
├── handoff (handoff)
└── sub-page → sub/page (page)
    └── derived (asset) (derived)
`.slice(1); // trim leading newline

        const output = await getOutput(tmpDir, "processed");

        expect(output).toBe(expected);
    });
    it("should render the tree correctly (after resolving)", async () => {
        const expected: string = `
\x1b[32mSuccessfull Build\x1b[0m

source at ${path.relative("", path.join(tmpDir, "src"))}
output at ${path.relative("", path.join(tmpDir, "dist"))}

context tree after resolving phase:

[root] (page)
├── assets (container)
│   ├── image-a (asset)
│   ├── image-b (asset)
│   └── sub-assets (container)
│       └── font (asset)
├── handoff (handoff)
└── sub/page (page)
    └── derived (asset) (derived)
`.slice(1); // trim leading newline

        const output = await getOutput(tmpDir, "resolved");

        expect(output).toBe(expected);
    });
    it("should render the tree correctly (after finalizing)", async () => {
        const expected: string = `
\x1b[32mSuccessfull Build\x1b[0m

source at ${path.relative("", path.join(tmpDir, "src"))}
output at ${path.relative("", path.join(tmpDir, "dist"))}

context tree after finalizing phase:

[root] - 11B (page)
├── assets (container)
│   ├── image-a - 11B (asset)
│   ├── image-b - 11B (asset)
│   └── sub-assets (container)
│       └── font - 11B (asset)
├── handoff - 22B (handoff)
└── sub/page - 11B (page)
    └── derived - 11B (asset) (derived)
`.slice(1); // trim leading newline

        const output = await getOutput(tmpDir, "finalized");

        expect(output).toBe(expected);
    });
    it("should render the tree correctly (after outputting)", async () => {
        const expected: string = `
\x1b[32mSuccessfull Build\x1b[0m

source at ${path.relative("", path.join(tmpDir, "src"))}
output at ${path.relative("", path.join(tmpDir, "dist"))}

context tree after output phase:

[root] (directory)
├── index.html - 11B (file)
├── assets (directory)
│   ├── image-a - 11B (file)
│   ├── image-b - 11B (file)
│   └── sub-assets (directory)
│       └── font - 11B (file)
├── handoff (directory)
│   ├── asset - 11B (file)
│   └── index.html - 11B (file)
└── sub (directory)
    └── page (directory)
        ├── derived - 11B (file)
        └── index.html - 11B (file)
`.slice(1); // trim leading newline

        const output = await getOutput(tmpDir, "outputted");

        expect(output).toBe(expected);
    });
});
