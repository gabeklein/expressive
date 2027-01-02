import { register } from "@expressive/env";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadConfigFromFile } from "vite";

import { scanApi } from "../vite/api";
import { nodeMode, viteConfigFile } from "../vite/config";
import { describe, type Described } from "./document";

/** The OpenAPI document of the project at `root`, without a dev server or build. */
export async function describeProject(root: string): Promise<Described> {
  if (!existsSync(join(root, "api"))) throw new Error("No api/ folder here to describe.");

  register();

  const { routes, problems } = scanApi(root);

  if (problems.length) throw new Error(problems.join("\n"));

  const file = viteConfigFile(root);
  const loaded = file ? await loadConfigFromFile({ command: "build", mode: nodeMode() ?? "production" }, file, root) : null;
  const { base = "/", resolve } = loaded?.config ?? {};

  return describe(root, { prefix: `${base.startsWith("/") ? base : "/"}api`, routes, resolve });
}
