import { Model } from '@expressive/mvc';

export interface TypeInfo {
  /** Opaque, stable for the life of the process. */
  typeId: string;
  /** Resolved display name - see `label`. */
  type: string;
  /**
   * Construction stack captured at first sight, from the class's own constructor, for a source-map resolver.
   *
   * Frames under `node_modules` are dropped, unless no others remain.
   */
  site: string;
}

const info = new Map<typeof Model, TypeInfo>();
const labels = new Map<typeof Model, string>();
const names = new Map<string, string>();
let count = 0;

function site(Type: typeof Model) {
  const { stackTraceLimit: limit } = Error;
  const limited = typeof limit == 'number';

  if (limited) Error.stackTraceLimit = 50;

  const stack = String(new Error().stack).split('\n').slice(1);

  if (limited) Error.stackTraceLimit = limit;

  const own = stack.findIndex((row) => row.includes(`new ${Type.name} `));
  const frames = stack.slice(Math.max(own, 0));
  const app = frames.filter((row) => !row.includes('/node_modules/'));
  const library = own < 0 ? frames : frames.slice(0, 1);

  return (app.length ? app : library).slice(0, 10).join('\n');
}

export function register(Type: typeof Model): TypeInfo {
  let row = info.get(Type);
  if (!row) {
    info.set(Type, (row = { typeId: `T${++count}`, type: '', site: site(Type) }));
  }
  return row;
}

export function seen(Type: typeof Model): TypeInfo {
  const row = register(Type);
  row.type = labelOf(Type);
  return { ...row };
}

export function labelOf(Type: typeof Model): string {
  const row = register(Type);
  const explicit = labels.get(Type) ?? (Type as { displayName?: string }).displayName;
  if (explicit) return explicit;
  const named = names.get(row.typeId) ?? names.get(row.site);
  if (named) return named;
  return Type.name.length > 2 ? Type.name : row.typeId;
}

/** Name a class for addresses and the journal - wins over `displayName`, `resolve()` names and the class name. */
export function label(Type: typeof Model, name: string): void {
  labels.set(Type, name);
}

/** Supply resolved names keyed by `typeId` or `site`, e.g. from a source-map pass. */
export function resolve(table: Record<string, string>): void {
  for (const [key, name] of Object.entries(table)) names.set(key, name);
}

export function forget(): void {
  info.clear();
  labels.clear();
  names.clear();
  count = 0;
}
