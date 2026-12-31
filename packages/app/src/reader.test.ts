import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let root: string;

const { argv, send } = process;

/** Runs the reader on an `index.ts` of `source`. Resolves what it sends, once it ends. */
async function read(source: string) {
  const file = join(root, 'index.ts');
  const sent = vi.fn((_: unknown, done: () => void) => done());

  vi.resetModules();
  writeFileSync(file, source);
  process.argv = [...argv.slice(0, 2), file];
  process.send = sent as never;

  vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);

  await import('./reader');
  await vi.waitFor(() => expect(sent).toHaveBeenCalled(), 5000);

  return sent.mock.lastCall![0];
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'app-reader-')));
});

afterEach(() => {
  process.argv = argv;
  process.send = send;
  vi.restoreAllMocks();
  rmSync(root, { recursive: true });
});

it("will send the app's half of index.ts, with the project's aliases", async () => {
  writeFileSync(join(root, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "~/*": ["./*"] } } }');
  writeFileSync(join(root, 'name.ts'), 'export const id: string = "a.b";');

  expect(await read(`import { id } from "~/name"; export default { [Symbol.for("@expressive/app#native")]: { id } };`)).toEqual({ native: { id: 'a.b' } });
  expect(await read('export default {};')).toEqual({ native: undefined });
  expect(await read('')).toEqual({ native: undefined });
});

it('will send the error of an index.ts that throws', async () => {
  expect(await read('throw new Error("no database");')).toEqual({ error: expect.stringContaining('no database') });
});
