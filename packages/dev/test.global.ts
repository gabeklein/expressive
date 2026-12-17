import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export default function setup() {
  const mvc = fileURLToPath(new URL("../mvc/", import.meta.url));

  if (!existsSync(`${mvc}dist/index.js`)) execFileSync("bun", ["run", "build"], { cwd: mvc, stdio: "inherit" });
}
