import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  Command,
  InvalidArgumentError
} from "commander";
import { resize } from "./image.ts";

const file = (path: string, before: string[] = []) => {
  if (!existsSync(path))
    throw new InvalidArgumentError("No such file.");

  return [...before, resolve(path)];
};

const size = (text: string) => {
  const value = Number(text);

  if (!(value > 0))
    throw new InvalidArgumentError("Not a size.");

  return value;
};

new Command("resize")
  .description("Resize pictures.")
  .argument("<files...>", "pictures", file)
  .option("-w, --width <number>", "", size, 800)
  .action(async (
    files: string[],
    { width }: { width: number }
  ) => {
    for (const file of files)
      await resize(file, width);
  })
  .parseAsync();
