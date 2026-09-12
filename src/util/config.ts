import {
    FullTartanContext,
    initializeContext,
    loadObject,
    PartialTartanContext,
    TartanContextFile,
    TartanInput,
} from "@tartan/core";
import { TartanArgs } from "../program.js";
import { Logger } from "pino";
import path from "node:path";
import { inspect } from "node:util";

export type TartanConfigFile = {
    /**
     * The root of the website's source directory.
     */
    sourceDirectory?: string;
    /**
     * The directory to output files to.
     */
    outputDirectory?: string;
    /**
     * Either a module specifier pointing at an object file that provides an unitialized context object, or the uninitialized object itself.
     */
    rootContext?: string | TartanContextFile;
};

export type TartanConfigParams = Omit<TartanConfigFile, "rootContext"> & {
    rootContext?: string;
};

export type TartanConfig = Required<
    Omit<TartanConfigFile, "rootContext"> & {
        /**
         * A fully initialized context object to use as the root.
         */
        rootContext: FullTartanContext;
    }
>;

/**
 * Given CLI Args, load and fully initialize all the config needed.
 */
export async function loadConfig(
    cliArgs: TartanArgs,
    logger: Logger,
): Promise<TartanConfig> {
    // Try to load a config file (defaulting to an empty object)
    const configFile: TartanInput<TartanConfigFile> =
        await loadObject<TartanConfigFile>(cliArgs.config, {}, logger);
    logger.debug(`loaded config file\n${inspect(configFile.value)}`);

    // set source and output directories, giving priority to CLI args over the values in the config file.
    let sourceDirectory: string;
    if (cliArgs.source) {
        sourceDirectory = path.resolve(cliArgs.source);
        logger.debug(`using source dir "${cliArgs.source}" from CLI arguments`);
    } else if (configFile.value.sourceDirectory) {
        sourceDirectory = path.resolve(configFile.value.sourceDirectory);
        logger.debug(
            `using source dir "${configFile.value.sourceDirectory}" from config file`,
        );
    } else {
        sourceDirectory = "src";
        logger.debug(`using source dir "src" (the default)`);
    }
    const outputDirectory: string = path.resolve(
        cliArgs.output ?? configFile.value.outputDirectory ?? "dist",
    );

    // loading the root context is more complex
    // for now we'll just have it inherit from a default root context, for simplicity
    const baseContext: FullTartanContext = {
        pageMode: "directory",
        pageSource: "index.html",
    };
    let contextFile: TartanInput<TartanContextFile>;
    if (cliArgs.rootContext) {
        // load from the file provided in CLI args, if one exists
        contextFile = await loadObject<TartanContextFile>(
            cliArgs.rootContext,
            {},
            logger,
        );
    } else if (typeof configFile.value.rootContext === "string") {
        // load from the file specified in the config file, if it's a path rather than an actual object
        contextFile = await loadObject<TartanContextFile>(
            configFile.value.rootContext,
            {},
            logger,
        );
    } else {
        // just use the raw object provided in the config file
        contextFile = new TartanInput(
            configFile.value.rootContext ?? {},
            configFile.url,
            "",
            "default",
        );
    }

    // initialize the context, wherever it's from
    const initializedContext: PartialTartanContext = await initializeContext(
        {
            "~source-directory": sourceDirectory,
        },
        contextFile,
        logger,
    );

    // merge with the base context
    const rootContext: FullTartanContext = {
        ...baseContext,
        ...initializedContext,
    } as FullTartanContext; // I'll make guarantees later

    const processedConfig: TartanConfig = {
        sourceDirectory,
        outputDirectory,
        rootContext,
    };
    return processedConfig;
}
