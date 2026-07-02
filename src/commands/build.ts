import { TartanArgs } from "../program.js";
import { loadConfig } from "../util/config.js";
import {
    useOutput,
    TestableCommandModule,
    formatError,
} from "../util/outputs.js";
import { inspect } from "node:util";
import { build, BuildResult, TartanConfig } from "@tartan/core";
import { transports } from "winston";
import { writeFile } from "node:fs/promises";
import path from "node:path";

export default <TestableCommandModule<{}, TartanArgs>>{
    command: "build",
    describe: "Build a tartan project",
    handler: async (args, output) => {
        const { logger, stdout } = useOutput(output);
        const config: TartanConfig = await loadConfig(args, logger);
        console.log(args);
        console.log(config);
        logger.debug(`using config\n${inspect(config, { colors: true })}`);
        try {
            const result: BuildResult = await build(config, [
                new transports.Console(),
            ]);

            await writeFile(
                path.join(config.outputDirectory, "buildinfo.json"),
                JSON.stringify(result),
            );
        } catch (err: any) {
            logger.error(formatError(err));
        }
    },
};
