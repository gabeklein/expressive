import { arg } from "@expressive/cli";
import { Model } from "@expressive/mvc";
import { writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const EXITS = Symbol.for("@expressive/cli#exits");

export default class OpenApi extends Model {
  /** Has the bin exit when this is done, as a schema's module can leave a timer running. */
  [EXITS] = true;

  file = arg({ type: "path", default: "openapi.json", help: "where to write it" });

  async run() {
    const { describeProject } = await import("../openapi/project");
    const root = process.cwd();
    const file = resolve(root, this.file);
    const { document, open } = await describeProject(root);

    writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`);
    console.log(`Wrote ${relative(root, file)}.${open.length ? ` Left open:\n${open.map(line => `  ${line}`).join("\n")}` : ""}`);
  }
}
