import type { Route } from "@expressive/router";

import { NUMBER } from "../number";
import type { Key } from "../vite/params";

/** A module's `Params`: its tag and keys, shared by the routes generated for it and its reads. */
export interface Level {
  tag: string;
  keys: Key[];
}

/** A generated route's `Params` - its level, and the names its keys match as. */
export interface Bound {
  level: Level;
  names: string[];
  /** Static names beside its first key - a param never takes one. */
  taken?: string[];
}

const LAST = new WeakMap<Route, Record<string, unknown>>();
const BOUND = new WeakMap<Route, Bound>();

export const boundOf = (route: Route): Bound | undefined => BOUND.get(route.is);

export function bind(route: Route, bound: Bound | undefined) {
  if (bound) BOUND.set(route.is, bound);
  else BOUND.delete(route.is);
}

/** How many keys a route's own path fills - its `to` past the module's segment, less a rest. */
const carried = (route: Route) => route.to.split("/").slice(1).filter(part => part !== "*").length;

const rawOf = (match: Record<string, string>, { level, names }: Bound) =>
  level.keys.map((key, i) => (key.kind === "rest" ? match["*"] : match[names[i]]));

/** Whether a matched route's segments convert - a number key holds a number, the first key no static name beside it. */
export function valid(route: Route, bound: Bound): boolean {
  const { match } = route;
  const raw = match && rawOf(match, bound);

  return !raw || (!bound.taken?.includes(raw[0]?.toLowerCase()!) && raw.every((raw, i) => bound.level.keys[i].kind !== "number" || raw === undefined || NUMBER.test(raw)));
}

/** A route's params, converted - the last ones it matched once it no longer matches. */
export function values(route: Route, bound: Bound): Record<string, unknown> | undefined {
  const { match, is } = route;

  if (!match) return LAST.get(is);

  const raw = rawOf(match, bound);
  const found = Object.fromEntries(bound.level.keys.map(({ name, kind, value }, i) => [
    name,
    kind === "rest" ? (raw[i] ? raw[i]!.split("/") : []) : raw[i] === undefined ? value : kind === "number" ? Number(raw[i]) : raw[i],
  ]));

  LAST.set(is, found);
  return found;
}

const nearest = (route: Route | undefined): [Route, Bound] | undefined => {
  for (let at = route; at; at = at.parent) {
    const bound = boundOf(at);
    if (bound) return [at, bound];
  }
};

/** A relative path resolved below a bare path, with the defaults it left out filled in. */
export function filled(route: Route, resolved: string): string {
  const [at, bound] = nearest(route) ?? [];

  if (!at) return resolved;

  const missing = bound!.level.keys.slice(carried(at)).filter(key => key.kind !== "rest");
  const base = at.router.anchor(at).slice(0, -1);
  const below = resolved.slice(base.length);

  if (!missing.length || !resolved.startsWith(base + "/") || /^\/([?#]|$)/.test(below)) return resolved;

  return [base, ...missing.map(key => key.value), ""].join("/") + below.slice(1);
}

/** The path a route serves with `next` merged over its params, defaults filled - `undefined` off the current path. */
export function pathOf(route: Route, bound: Bound, next: Record<string, unknown>): string | undefined {
  const { keys } = bound.level;
  const anchor = route.router.anchor(route).slice(0, -1);

  for (const key in next)
    if (!keys.some(({ name }) => name === key))
      throw new Error(`${bound.level.tag}: Params has no "${key}" - it declares ${keys.map(({ name }) => name).join(", ")}.`);

  if (anchor.includes("/:")) return;

  const defaults = Object.fromEntries(keys.map(({ name, kind, value }) => [name, kind === "rest" ? [] : value]));
  const merged = { ...defaults, ...values(route, bound), ...next };
  const parts = anchor.split("/");
  const tail = keys.flatMap(({ name, kind }) => (kind === "rest" ? (merged[name] as string[]) : [String(merged[name])]));

  return [...parts.slice(0, parts.length - carried(route)), ...tail].join("/");
}

/** `next` under the names its keys match as, for a route off the current path. */
export const renamed = ({ level, names }: Bound, next: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(next).map(([key, value]) => [names[level.keys.findIndex(({ name }) => name === key)], String(value)]));
