import type { Settings } from "../settings";

const GUIDE = "https://github.com/gabeklein/expressive/tree/main/packages/dev#";
const KEYS = new Set(["target", "port", "handle"]);

/** Throw if `settings` holds a key 0.7 does not read, naming where it went; `exports` are the file's named ones. `env` is read only from `index.dev.ts`. */
export function check(settings: unknown, exports: Iterable<string> = [], file: "index.ts" | "index.dev.ts" = "index.ts"): Settings {
  const fail = (message: string, section = "from-06"): never => {
    throw new Error(`${file}: ${message} See ${GUIDE}${section}`);
  };

  if (settings === undefined && file === "index.dev.ts") return fail("no default export - export the settings, `export default settings`.");
  if (typeof settings != "object" || settings === null) return fail("the default export is not config({ ... }).");

  for (const name of exports) if (name === "bindings") fail("`bindings` became `settings.env`, set in index.dev.ts.");

  for (const [key, value] of Object.entries(settings)) {
    if (KEYS.has(key)) continue;
    if (key === "env" && file === "index.dev.ts") {
      if (value !== undefined && typeof value != "function") fail("`env` is a function returning the bindings: `settings.env = async () => ({ ... })`.");
      continue;
    }
    if (key === "fetch" || key === "around") fail("`fetch` and `around` became `handle`.");
    if (key === "env") fail("`env` is set in index.dev.ts, never index.ts.");
    if (key === "remote") fail("`remote` is gone - a call is named by its path on every build.");
    if (key === "host") fail("`host` became server.ts beside index.ts: import the app from `@expressive/dev/fetch` (or a Node listener from `@expressive/dev/node`) and export what the host needs.", "server-entry");
    if (typeof value == "function") fail(`\`${key}\` goes in server.ts, beside the app it exports.`);

    fail(`\`${key}\` is not a setting.`);
  }

  return settings as Settings;
}
