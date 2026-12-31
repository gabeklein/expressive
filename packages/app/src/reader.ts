import { dirname } from 'node:path';
import { runnerImport } from 'vite';

import { registerEnv } from './server';
import { NATIVE } from './settings';

/** Sends what the `index.ts` it is given holds for the app, then ends - and with it whatever that file started. */
async function read(file: string) {
  registerEnv();

  const { module } = await runnerImport<{ default?: { [NATIVE]?: object } }>(file, {
    root: dirname(file),
    configFile: false,
    logLevel: 'silent',
    resolve: { tsconfigPaths: true }
  });

  return { native: module.default?.[NATIVE] };
}

process.on('disconnect', () => process.exit());

read(process.argv[2])
  .catch((error) => ({ error: error?.stack || String(error) }))
  .then((result) => process.send!(result, () => process.exit()));
