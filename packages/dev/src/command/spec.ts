import { arg } from "@expressive/cli";
import { register } from "@expressive/env";
import { Model } from "@expressive/mvc";
import { relative, resolve } from "node:path";

const EXITS = Symbol.for("@expressive/cli#exits");

export default class Spec extends Model {
  /** Has the bin exit when this is done, as a schema's module can leave a timer running. */
  [EXITS] = true;

  file = arg({ type: "path", default: "dist/openapi.json", help: "where to write it" });

  async run() {
    const { writeSpec } = await import("../openapi/project");
    const root = process.cwd();
    const file = resolve(root, this.file);

    register();

    const open = await writeSpec(root, file);

    if (!open) throw new Error("No routes in api/ to describe.");

    console.log(`Wrote ${relative(root, file)}.${open.length ? ` Left open:\n${open.map(line => `  ${line}`).join("\n")}` : ""}`);
  }
}
