import { existsSync, globSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) return [];
    return existsSync(join(path, 'App.tsx')) ? [path] : pages(path);
  });

const examples = ['pages', ...globSync('../packages/*/examples')].flatMap(pages);

test('will have a spec beside every example', () => {
  test.skip(test.info().project.name != 'react', 'host-independent');

  const missing = examples.filter((dir) => !existsSync(join(dir, 'App.spec.ts')));
  expect(missing).toEqual([]);
});

test('will have a Page beside every example but the featured apps', () => {
  test.skip(test.info().project.name != 'react', 'host-independent');

  const missing = examples.filter(
    (dir) => !dir.startsWith(join('pages', 'featured')) && !existsSync(join(dir, 'Page.tsx'))
  );
  expect(missing).toEqual([]);
});
