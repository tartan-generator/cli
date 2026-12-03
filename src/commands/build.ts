import { TartanArgs } from "../program.js";
import { loadConfig } from "../util/config.js";
import {
    useOutput,
    TestableCommandModule,
    formatError,
} from "../util/outputs.js";
import { inspect } from "node:util";
import { build, BuildResult, TartanConfig } from "@tartan/core";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pino } from "pino";

export default <TestableCommandModule<{}, TartanArgs>>{
    command: "build",
    describe: "Build a tartan project",
    handler: async (args, output) => {
        const { logger, stdout } = useOutput(output, args.verbose);

        const config: TartanConfig = await loadConfig(args, logger);
        logger.debug(`using config\n${inspect(config)}`);
        logger.debug("purging previous output");
        await rm(config.outputDirectory, {
            force: true,
            recursive: true,
        });
        await mkdir(config.outputDirectory, {
            recursive: true,
        });
        try {
            logger.info(`building source at ${config.sourceDirectory}`);
            await writeFile(
                path.join(config.outputDirectory, "buildstatus"),
                "ongoing",
            );
            const buildLogsPath: string = path.join(
                config.outputDirectory,
                "buildlogs",
            );
            logger.info(`writing build logs to ${buildLogsPath}`);

            const buildLogger = pino({
                name: "Tartan Core",
                level: "trace",
                base: {},
                transport: {
                    target: "pino/file",
                    options: {
                        destination: buildLogsPath,
                    },
                },
            });
            const result: BuildResult = await build(config, buildLogger);
            logger.info(`build outputted to ${config.outputDirectory}`);

            const buildInfoPath: string = path.join(
                config.outputDirectory,
                "buildinfo.json",
            );
            logger.info(`writing build info to ${buildInfoPath}`);
            await writeFile(buildInfoPath, JSON.stringify(result));
            await writeFile(
                path.join(config.outputDirectory, "buildstatus"),
                "completed",
            );
        } catch (err: any) {
            logger.error(formatError(err));
            await writeFile(
                path.join(config.outputDirectory, "buildstatus"),
                "failed",
            );
        }
    },
};
