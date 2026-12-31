import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const own = (file: string) => fileURLToPath(new URL(file, import.meta.url));

/** What a process running NativeScript's CLI needs: this package's config, holding the app's from `index.ts`. */
export async function configured(reader = own('./reader.js')) {
  const root = process.cwd();
  const file = join(root, 'index.ts');

  for (const name of ['nativescript.config.ts', 'nativescript.config.js'])
    if (existsSync(join(root, name))) throw new Error(`${name} is not read - in index.ts, set its \`id\` in config, and the rest you need under \`nativescript\`. Then delete it.`);

  const { native, error } = existsSync(file) ? await read(reader, file) : {};

  if (error) throw new Error(`index.ts failed to load.\n${error}`);

  if (!native?.id)
    throw new Error(`index.ts names no app. Give it an id:

  import { config } from "@expressive/app";

  export default config({ id: "com.example.app" });`);

  return {
    NATIVESCRIPT_CONFIG_NAME: own('../nativescript.config.ts'),
    EXPRESSIVE_NATIVE: JSON.stringify({
      ...native,
      android: { v8Flags: '--expose_gc', markingMode: 'none', ...native.android },
      appPath: 'app',
      bundler: 'vite',
      bundlerConfigPath: own('../dist/config.js')
    })
  };
}

type Read = { native?: { id?: string; android?: object }; error?: string };

/** Runs `index.ts` in a process of its own, as it can open what would keep this one alive. */
const read = (reader: string, file: string) =>
  new Promise<Read>((resolve) => {
    fork(reader, [file], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [] })
      .on('message', (result) => resolve(result as Read))
      .on('exit', (code, signal) => resolve({ error: `It ended the process with ${signal ?? `code ${code}`}.` }));
  });
