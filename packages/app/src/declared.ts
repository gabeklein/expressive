import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Whether the project's own package.json lists this package - a workspace can hold a web app beside it, and `expressive` finds both. */
export function declared(dir = process.cwd()): boolean {
  const file = join(dir, 'package.json');

  if (existsSync(file)) {
    const { dependencies, devDependencies } = JSON.parse(readFileSync(file, 'utf8'));

    return '@expressive/app' in { ...dependencies, ...devDependencies };
  }

  return dirname(dir) != dir && declared(dirname(dir));
}
