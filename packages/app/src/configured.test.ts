import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { configured } from './configured';

let root: string;

const put = (file: string, source: string) => (writeFileSync(join(root, file), source), join(root, file));
const reader = (source: string) => put('reader.mjs', source);

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'app-config-')));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true });
});

it("will add what an app needs to what index.ts gives, in this package's config file", async () => {
  put('index.ts', '');

  const send = (native: object) => reader(`process.send({ native: ${JSON.stringify(native)} }); setInterval(() => {}, 1000).unref();`);
  const env = await configured(send({ id: 'a.b', appPath: 'mine', ios: { id: 'a.ios' }, android: { markingMode: 'full' } }));
  const { bundlerConfigPath, ...rest } = JSON.parse(env.EXPRESSIVE_NATIVE);

  expect(env.NATIVESCRIPT_CONFIG_NAME).toMatch(/packages\/app\/nativescript\.config\.ts$/);
  expect(bundlerConfigPath).toMatch(/packages\/app\/dist\/config\.js$/);
  expect(rest).toEqual({ id: 'a.b', appPath: 'app', bundler: 'vite', ios: { id: 'a.ios' }, android: { v8Flags: '--expose_gc', markingMode: 'full' } });
});

it('will say what to write where index.ts is missing or names no app', async () => {
  await expect(configured()).rejects.toThrow('export default config({ id: "com.example.app" });');

  put('index.ts', '');
  await expect(configured(reader('process.send({});'))).rejects.toThrow('index.ts names no app');
});

it("will fail with index.ts's own error, or where it ends the process", async () => {
  put('index.ts', '');
  await expect(configured(reader('process.send({ error: "Error: no database" });'))).rejects.toThrow('index.ts failed to load.\nError: no database');
  await expect(configured(reader('process.exit(4)'))).rejects.toThrow('It ended the process with code 4.');
  await expect(configured(reader('process.kill(process.pid, "SIGKILL")'))).rejects.toThrow('It ended the process with SIGKILL.');
});

it.each(['nativescript.config.ts', 'nativescript.config.js'])("will refuse the project's own %s", async (name) => {
  put(name, '');
  await expect(configured()).rejects.toThrow(`${name} is not read - in index.ts, set its \`id\``);
});
