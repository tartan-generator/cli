import { Writable } from "node:stream";
import { inspect } from "node:util";
import { Logger, pino } from "pino";
import PinoPretty from "pino-pretty";
import { CommandModule } from "yargs";

export type TestableOutput = {
    logger: Logger;
    /**
     * For outputting things that aren't logs, like a representation of the context tree or smth.
     */
    stdout: Writable;
};
export type TestableCommandModule<T = {}, U = {}> = Omit<
    CommandModule<T, U>,
    "handler"
> & {
    handler: (
        ...params: [
            ...Parameters<CommandModule<T, U>["handler"]>,
            output?: TestableOutput,
        ]
    ) => ReturnType<CommandModule<T, U>["handler"]>;
};

export function formatError(err: Error): string {
    return inspect(err, { colors: true }).replace(/^Error: /, "");
}

export function useOutput(
    output: TestableOutput | undefined,
    verbosity?: number,
): TestableOutput {
    return (
        output ?? {
            logger: pino(
                {
                    level: ["info", "debug", "trace"][
                        Math.min(verbosity ?? 0, 2)
                    ],
                    base: undefined,
                },
                PinoPretty({
                    colorize: true,
                    translateTime: "SYS:HH:MM:ss",
                    ignore: "pid,hostname",
                }),
            ),
            stdout: process.stdout,
        }
    );
}
