import { init, parse } from "es-module-lexer";
import { transformWithOxc } from "vite";
import { moduleOf, type Value } from "@expressive/rpc/vite";

/** What a module exports, read from its source - names, and whether its `default` is a class. */
export interface Scan {
  exports: string[];
  classDefault?: boolean;
}

export async function scanExports(source: string, path: string): Promise<Scan> {
  const { code } = await transformWithOxc(source, path, { jsx: { runtime: "automatic" } });

  await init;

  const entries = parse(code)[1];
  const value = moduleOf(path, source).exports.get("default");
  const classDefault = entries.some(entry => entry.n === "default") ? kindOf(value) : false;

  return { exports: entries.map(entry => entry.n), classDefault };
}

function kindOf(value: Value): boolean | undefined {
  if (value?.type === "ClassDeclaration" || value?.type === "ClassExpression") return true;
  if (value?.type === "FunctionDeclaration" || value?.type === "FunctionExpression" || value?.type === "ArrowFunctionExpression") return false;
}
