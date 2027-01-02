import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadConfigFromFile } from "vite";

import { scanApi } from "../vite/api";
import { nodeMode, viteConfigFile } from "../vite/config";
import { describe, type Described } from "./document";

/** The OpenAPI document of the project at `root`, without a dev server or build - none where `api/` has no route to list. */
export async function describeProject(root: string): Promise<Described | undefined> {
  if (!existsSync(join(root, "api"))) return;

  const { routes, problems } = scanApi(root);

  if (problems.length) throw new Error(problems.join("\n"));
  if (!routes.some(({ kind }) => kind === "route")) return;

  const file = viteConfigFile(root);
  const loaded = file ? await loadConfigFromFile({ command: "build", mode: nodeMode() ?? "production" }, file, root) : null;
  const { base = "/", resolve } = loaded?.config ?? {};
  const described = await describe(root, { prefix: `${base.startsWith("/") ? base : "/"}api`, routes, resolve });

  return Object.keys(described.document.paths as object).length ? described : undefined;
}

/** Write the project's document to `file`, if it has one. Resolves what the document leaves open. */
export async function writeSpec(root: string, file: string): Promise<string[] | undefined> {
  const described = await describeProject(root);

  if (!described) return;

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(described.document, null, 2)}\n`);

  return described.open;
}
