import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Items of `from` that are in `to`, in order. */
export function match(from: string[], to: string[]) {
  const pairs: [number, number][] = [];
  const last: [number, number][] = [];
  let start = 0;
  let a = from.length;
  let b = to.length;

  while (start < a && start < b && from[start] == to[start])
    pairs.push([start, start++]);
  while (a > start && b > start && from[a - 1] == to[b - 1])
    last.unshift([--a, --b]);

  const best = Array.from(
    { length: a - start + 1 },
    () => new Uint16Array(b - start + 1)
  );
  const at = (i: number, j: number) => best[i - start]![j - start]!;

  for (let i = a - 1; i >= start; i--)
    for (let j = b - 1; j >= start; j--)
      best[i - start]![j - start] =
        from[i] == to[j]
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));

  for (let i = start, j = start; i < a && j < b;)
    if (from[i] == to[j]) pairs.push([i++, j++]);
    else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;

  return [...pairs, ...last];
}

/** Both sets of changes to `base`, or nothing if they conflict. */
export async function merge(ours: string, base: string, theirs: string) {
  const folder = mkdtempSync(join(tmpdir(), 'expressive-edit-'));
  const files = Object.entries({ ours, base, theirs }).map(([name, source]) => {
    const file = join(folder, name);
    writeFileSync(file, source);
    return file;
  });

  try {
    return await new Promise<string | undefined>((done) =>
      execFile(
        'git',
        ['merge-file', '-p', ...files],
        { maxBuffer: 2 ** 24 },
        (error, out) => done(error ? undefined : out)
      )
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
